"""Internal local Evidence Writer. Never registered as an agent tool."""
import json
from pathlib import Path
from .contracts import canonical


class LocalEvidence:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def export(self, task, operations, events):
        # Fixed filenames under an operator-selected local artifact directory.
        outputs = {'task.json': task, 'operations.json': operations, 'events.json': events,
                   'report.json': task.get('report')}
        for name, value in outputs.items():
            path = self.root / name
            if path.is_symlink():
                raise ValueError('evidence_symlink')
            path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        report = task.get('report') or {'status': task['state'], 'findings': [], 'gaps': []}
        lines = ['# A1 local fixture report', '', 'Status: ' + report['status'], '',
                 'Real SDK Runner; scripted decisions; synthetic source data; no real LLM/provider.', '']
        for conclusion in report.get('conclusions', []):
            lines += [conclusion['claim'] + ' Evidence steps: ' + ', '.join(conclusion['supported_by']), '']
        for item in report['findings']:
            lines += ['- ' + item['step_id'] + ' — ' + item['verification'] + ': ' + canonical(item['data']),
                      '  Source: ' + item['source'], '  Evidence SHA256: ' + item['evidence_hash']]
        if report['gaps']:
            lines += ['', 'Unverified sources: ' + ', '.join(report['gaps'])]
        path = self.root / 'report.md'
        if path.is_symlink():
            raise ValueError('evidence_symlink')
        path.write_text('\n'.join(lines).rstrip() + '\n')
        return {'root': str(self.root), 'files': list(outputs) + ['report.md']}
