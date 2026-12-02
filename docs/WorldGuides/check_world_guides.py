"""UC-T08-15: inspect generated PDFs; write checks to main Logs and preview images to .work.

Uses the already installed PyMuPDF for document verification only. Run from the project root.
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import re
import sys

import fitz


def inspect_guides(manifest_path):
    """Check two candidate PDFs against the builder's manifest; return True only if both pass.

    manifest_path is the existing .log path emitted by build_world_guides.cjs. Checks the
    100-page limit, visible fields, graph nodes/ports, flowcharts, boundaries and footers.
    Writes a .log report and inspection PNGs under .work. Invalid input raises its real error.
    """
    root = Path(__file__).resolve().parents[2]
    manifest_path = Path(manifest_path).resolve()
    manifest = json.loads(manifest_path.read_text(encoding='utf-8-sig'))
    if [world['version'] for world in manifest['worlds']] != ['V5.5', 'V6.5']:
        raise ValueError('Manifest must contain both distinct world recipes')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S%f')
    folder = root / '.work' / ('UC_GUIDE_PDF_INSPECTION_' + stamp)
    folder.mkdir(parents=True, exist_ok=True)
    stale_sources = [item['path'] for item in manifest['sourceFiles']
                     if hashlib.sha256((root / item['path']).read_bytes()).hexdigest() != item['sha256']]
    report = []
    for world in manifest['worlds']:
        version = world['version']
        path = Path(world['candidate']).resolve()
        if path.parent != Path(world['input']).resolve().parent or root / '.work' not in path.parents:
            raise ValueError('Candidate PDF must remain beside its print source under .work')
        with fitz.open(path) as doc:
            pages = [page.get_text() for page in doc]
            # Printed line wraps and repeated label spacing must not create false missing fields.
            text = re.sub(r'\s+', ' ', ' '.join(pages).replace('-\n', '-'))
            blank, footers, overflow = [], [], []
            for index, page in enumerate(doc):
                if len(pages[index].strip()) < 70:
                    blank.append(index + 1)
                expected = version + ' \u00b7 ' + str(index + 1) + ' / ' + str(len(doc))
                if expected not in re.sub(r'\s+', ' ', pages[index]):
                    footers.append(index + 1)
                for block in page.get_text('dict')['blocks']:
                    for line in block.get('lines', []):
                        for span in line['spans']:
                            x0, y0, x1, y1 = span['bbox']
                            if span['text'].strip() and (x0 < 0 or y0 < 0 or x1 > page.rect.width + 1 or y1 > page.rect.height + 1):
                                overflow.append({'page': index + 1, 'text': span['text'][:80]})
            terms = ['Lighting Graph', 'Vegetation Graph', 'Texture Graph', 'Game day (real minutes)',
                     'Start Scene Day/Night Preview', 'Stop Scene Day/Night Preview',
                     'Capture Manual Edits', 'Prototype library', 'High Start', 'High End',
                     'When Dense', 'Hand', 'Pointer']
            terms.extend(item['label'] for item in world['uiChecks'])
            terms.extend(item['location'] for item in world['uiChecks'])
            for graph in world['graphs']:
                terms.extend(node['name'] for node in graph['nodes'])
                terms.extend(setting['label'] for node in graph['nodes'] for setting in node['settings'])
                terms.extend(wire[key] for wire in graph['wires'] for key in ('input', 'output'))
            missing = sorted({term for term in terms if re.sub(r'\s+', ' ', term).lower() not in text.lower()})
            images = []
            for label, term in [('cover', ''), ('parent', 'World Size (km)'),
                                ('terrain_flow', 'Node Graph (terrain and water) · connected flowchart'),
                                ('lighting_flow', 'Lighting Graph · connected flowchart'),
                                ('clock', 'Game day (real minutes)'), ('water', '12.'),
                                ('texture_flow', 'Texture Graph · connected flowchart'),
                                ('prototypes', '20. Assign trees'),
                                ('vegetation_flow', 'Vegetation Graph · connected flowchart')]:
                index = next((i for i, value in enumerate(pages) if term.lower() in value.lower()), None)
                if index is None:
                    continue
                output = folder / (version + '_' + label + '.png')
                scale = min(1.25, 1800 / max(doc[index].rect.width, doc[index].rect.height))
                doc[index].get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False).save(output)
                images.append({'label': label, 'page': index + 1, 'path': str(output)})
            diagrams = []
            for graph in world['graphs']:
                found = [index + 1 for index, value in enumerate(pages)
                         if graph['title'] + ' · connected flowchart' in re.sub(r'\s+', ' ', value)]
                diagram_text = re.sub(r'\s+', ' ', ' '.join(pages[index - 1] for index in found).replace('-\n', '-'))
                diagram_terms = [term for node in graph['nodes'] for term in (node['reference'], node['name'])]
                diagram_terms.extend(label['name'] for panel in graph['panels'] for label in panel['portLabels'])
                diagram_terms.extend(str(wire['number']).zfill(2) for wire in graph['wires'])
                missing_diagram_terms = sorted({term for term in diagram_terms
                                                if re.sub(r'\s+', ' ', term).lower() not in diagram_text.lower()})
                diagrams.append({'graph': graph['title'], 'pages': found,
                                 'expected': len(graph['panels']),
                                 'node_count': len(graph['nodes']), 'wire_count': len(graph['wires']),
                                 'port_checks': len(diagram_terms), 'missing_labels': missing_diagram_terms,
                                 'passed': len(found) == 1 and len(graph['panels']) == 1 and not missing_diagram_terms})
                if len(found) == 1:
                    page = doc[found[0] - 1]
                    focus = {'LightingClimateWeather':'Weather Output', 'TerrainWater':'River Network',
                             'TextureMaterialShader':'Texture Splat', 'Vegetation':'Tree Scatter'}[graph['domain']]
                    matches = page.search_for(focus)
                    if matches:
                        centre = (matches[0].tl + matches[0].br) / 2
                        clip = fitz.Rect(centre.x - 330, centre.y - 240, centre.x + 330, centre.y + 300) & page.rect
                        output = folder / (version + '_' + graph['domain'] + '_ports.png')
                        page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), clip=clip, alpha=False).save(output)
                        images.append({'label': graph['domain'] + '_ports', 'page': found[0], 'path': str(output)})
            item = {'version': version, 'pages': len(doc), 'page_limit': 100, 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'coverage_checks': len(set(terms)), 'blank_pages': blank, 'missing_footers': footers, 'outside_page': overflow, 'missing_terms': missing, 'stale_sources': stale_sources, 'diagrams': diagrams, 'images': images, 'passed': len(doc) <= 100 and not (blank or footers or overflow or missing or stale_sources) and all(diagram['passed'] for diagram in diagrams)}
            report.append(item)
            print(version, 'pages:', len(doc), 'coverage checks:', len(terms), 'passed:', item['passed'], 'missing:', missing)
    log_path = root / 'Logs' / ('UC_ISOLATED_GUIDE_PDF_INSPECTION_' + stamp + '.log')
    log_path.write_text(json.dumps(report, indent=2), encoding='utf8')
    print('Inspection report:', log_path.relative_to(root))
    return all(item['passed'] for item in report)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Pass the manifest .log produced by build_world_guides.cjs')
    raise SystemExit(0 if inspect_guides(sys.argv[1]) else 1)
