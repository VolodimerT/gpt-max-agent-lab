"""Fixture-only data access. File Reader resolves keys inside the pinned fixture, not host paths."""
import copy
import json
from pathlib import Path
from .contracts import Denied, PROJECT, TOOLS, ToolObservation, canonical, digest


class FixtureTools:
    def __init__(self, path: Path):
        if path.is_symlink() or path.stat().st_size > 100_000:
            raise Denied('fixture_bound')
        self.path = path.resolve()
        self.raw = path.read_bytes()
        self.fixture = json.loads(self.raw)
        if (self.fixture.get('project_id') != PROJECT or
                self.fixture.get('classification') != 'synthetic_fixture'):
            raise Denied('fixture_scope')
        self.fixture_hash = digest(self.fixture)
        self.calls = []

    def check_unchanged(self):
        if self.path.is_symlink() or self.path.read_bytes() != self.raw:
            raise Denied('fixture_changed')

    def expected(self, tool, args):
        self.check_unchanged()
        if tool not in TOOLS:
            raise Denied('unknown_tool')
        args = {k: v for k, v in args.items() if k != 'step_id'}
        f = self.fixture
        if tool in ('repository_status', 'pull_requests'):
            if args:
                raise Denied('arguments')
            selector = 'repository' if tool == 'repository_status' else 'pull_requests'
            data = f[selector]
        elif tool in ('ci_status', 'commits'):
            if set(args) != {'commit_sha'}:
                raise Denied('arguments')
            sha = args['commit_sha']
            known = {f['repository']['head']} | {p['head'] for p in f['pull_requests']['items']}
            if sha not in known:
                raise Denied('commit_scope')
            key = 'ci' if tool == 'ci_status' else 'commits'
            selector = key + '/' + sha
            data = f[key].get(sha)
        elif tool == 'project_memory':
            if args != {'key': 'review_context'}:
                raise Denied('memory_scope')
            selector = 'memory/review_context'
            data = f['memory'].get('review_context')
        else:
            if args != {'path': 'README.md'}:
                raise Denied('file_scope')
            selector = 'files/README.md'
            data = f['files'].get('README.md')
        return selector, copy.deepcopy(data)

    def observation(self, tool, args):
        selector, data = self.expected(tool, args)
        return ToolObservation(tool, args, 'unavailable' if data is None else 'ok', data,
            {'uri': 'fixture://' + self.fixture_hash + '/' + selector,
             'fixture_hash': self.fixture_hash, 'selector': selector,
             'content_hash': digest(data), 'classification': 'synthetic_fixture'}).data_dict()

    def invoke(self, tool, arguments):
        observation = self.observation(tool, arguments)
        self.calls.append({'tool': tool, 'arguments': copy.deepcopy(arguments)})
        return ToolObservation(**observation)
