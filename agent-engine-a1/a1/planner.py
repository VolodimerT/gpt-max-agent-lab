"""Bounded natural-language planner; deterministic local policy, not LLM inference."""
import re
from .contracts import Plan, Step, REPO, Denied, digest
from .tools import SPECS
from .provenance import source_summary

def goal_spec(goal):
    """Supported intent is explicit and testable; no inferred permission expansion."""
    ids=sorted({int(x) for x in re.findall(r'(?:PR\s*#?\s*|pull request\s*#?\s*)(\d+)',goal,re.I)})
    pr=bool(re.search(r'\bPR\b|pull request|пул.?реквест',goal,re.I))
    ci=bool(re.search(r'\bCI\b|actions|сборк|провер.*pipeline',goal,re.I))
    commits=bool(re.search(r'commit|коммит',goal,re.I))
    general=not (pr or ci or commits)
    return {'requested_prs':ids,'needs_prs':pr or ci or general,'needs_ci':ci or general,'needs_commits':commits or ci or general}

class Planner:
    def plan(self,goal,authority):
        if not isinstance(goal,str) or not 1<=len(goal)<=2048: raise Denied('goal_length')
        if not re.search(r'анализ|провер|отч[её]т|analy[sz]|review|report|inspect',goal,re.I): raise Denied('unsupported_goal_need_repository_analysis')
        if not re.search(r'репозитор|repository|repo|github|PR|CI',goal,re.I): raise Denied('missing_repository_analysis_target')
        if re.search(r'\b(?:deploy|merge|delete|push|dispatch)\b|разверн|удали|объедини',goal,re.I): raise Denied('goal_outside_read_only_scope')
        targets=re.findall(r'\b[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\b',goal)
        if any(t!=REPO for t in targets): raise Denied('repository_scope')
        if authority.get('workflow')=='a2_research':
            steps=[Step('repository','github.repository.read',{'repository':REPO},[],'repository identity'),Step('open_prs','github.pull_requests.list',{'repository':REPO},['repository'],'open PR heads'),Step('report','evidence.write',{'report':{}},['open_prs'],'source-bound research report')]
            plan=Plan(1,digest(authority),steps,[x.id for x in steps]);plan.validate(SPECS);return plan
        repo={'repository':REPO}
        steps=[
            Step('context','memory.read',{},[],'permitted context with revision'),
            Step('task','tasks.get',{},['context'],'task revision'),
            Step('project','file.read',{'path':'fixtures/project.txt'},['context'],'project file SHA256'),
            Step('branches','github.branches',repo,['context'],'branch head revisions'),
            Step('prs','github.prs',repo,['branches'],'PR state and head references'),
            Step('commits','github.commits',repo,['branches'],'commit references'),
            Step('ci','github.ci',repo,['prs','commits'],'CI head and conclusion; unknown explicitly retained'),
            Step('report','evidence.write',{'report':{}},['project','task','branches','prs','commits','ci'],'derived report SHA256'),
            Step('task_status','tasks.set',{'status':'analyzed','expected_revision':1},['report'],'durable local status receipt'),
        ]
        spec=goal_spec(goal)
        omit=set()
        if not spec['needs_prs']:omit.add('prs')
        if not spec['needs_ci']:omit.add('ci')
        if not spec['needs_commits']:omit.add('commits')
        steps=[s for s in steps if s.id not in omit]
        for step in steps:step.depends_on=[d for d in step.depends_on if d not in omit]
        plan=Plan(1,digest(authority),steps,[s.id for s in steps]);plan.validate(SPECS);return plan

    def expand(self,plan):
        """Deterministic observation-dependent DAG expansion, bounded to two PRs.

        A report cannot ignore PR overflow: it records an explicit coverage gap.
        """
        from .research import expansion
        return expansion(plan)

    def replan(self,plan,failed):
        if failed.operation!='github.ci' or any(s.id=='ci_alternative' for s in plan.steps): return None
        failed.status='superseded'
        alt=Step('ci_alternative','github.statuses',{'repository':REPO},failed.depends_on[:],'commit statuses only; Actions details remain unverified')
        index=plan.steps.index(failed);plan.steps.insert(index+1,alt)
        for s in plan.steps:
            s.depends_on=['ci_alternative' if d==failed.id else d for d in s.depends_on]
        plan.required=['ci_alternative' if d==failed.id else d for d in plan.required]
        plan.version+=1;plan.reason='github.ci unavailable; allowed commit-status alternative'
        plan.validate(SPECS);return plan


def make_report(goal,steps):
    if any(s.id=='open_prs' for s in steps):
        from .research import report
        return report(goal,steps)
    observations=[{'step_id':s.id,'operation':s.operation,'output':s.observation['output'],
                   'output_hash':s.observation['output_hash'],'call_id':s.call_id}
                  for s in steps if s.status=='done' and s.operation not in ('evidence.write','tasks.set')]
    prs=next((x['output']['items'] for x in observations if x['operation']=='github.prs'),[])
    spec=goal_spec(goal)
    if spec['requested_prs']:prs=[p for p in prs if p['number'] in spec['requested_prs']]
    ci=next((x['output']['items'] for x in observations if x['operation']=='github.ci'),None)
    statuses=next((x['output']['items'] for x in observations if x['operation']=='github.statuses'),None)
    branches=next((x['output']['items'] for x in observations if x['operation']=='github.branches'),[])
    head=next((b['sha'] for b in branches if b['name']=='main'),None)
    unchecked=[]
    if statuses is not None: unchecked.append('Actions details unavailable; commit statuses do not establish Actions success')
    if ci is not None and not any(x.get('head_sha')==head for x in ci): unchecked.append('No CI observation matches the main head')
    if ci is not None and any(x.get('conclusion') is None for x in ci): unchecked.append('Some CI results are pending or unknown')
    pr_findings=[]
    for pr in prs:
        matches=[x for x in (ci or []) if x.get('head_sha')==pr.get('head')]
        pr_findings.append({'number':pr['number'],'head':pr['head'],'source':pr['url'],'state':pr['state'],'draft':pr['draft'],
                            'ci_observations':matches,'ci_verified':bool(matches) and all(x.get('conclusion') is not None for x in matches)})
        if not matches:unchecked.append(f"PR #{pr['number']} head has no matching CI observation")
    profiles=sorted({x['output']['profile'] for x in observations if 'profile' in x['output']})
    if 'fixture_only' in profiles: unchecked.append('Synthetic fixtures: current live GitHub state is not verified')
    sources=source_summary(observations)
    if sources['status']=='MIXED':unchecked.append('MIXED live/fixture sources; fixture data is not live-source evidence')
    if not sources['complete']:unchecked.append('UNVERIFIED or partial source observations remain')
    return {'goal':goal,'goal_spec':spec,'repository':REPO,'main_head':head,'profiles':profiles,
            'pull_requests':prs,'pr_findings':pr_findings,'ci':ci,'alternative_statuses':statuses,'unverified':unchecked,
            'conclusion':f'Observed {len(prs)} PRs; production and security acceptance are outside this analysis.',
            'evidence':observations,'source_status':sources,
            'binding':{'goal_hash':digest(goal),'intent_hash':observations[0]['output']['binding'].get('intent_hash') if observations else None}}
