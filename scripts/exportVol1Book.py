#!/usr/bin/env python3
"""Deterministic 1-command Vol 1 Google Doc -> src/data/vol1Book.json exporter.

Usage:
  python3 scripts/exportVol1Book.py                  # Fetches live Vol 1 Doc via gdocs CLI
  python3 scripts/exportVol1Book.py --input path.json # Compiles from a saved dump-stubby JSON
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
from typing import Any

VOL1_DOC_ID = "1jqSHbMxaSA74I6tn8bd9Ac7HclUFc0kvhMkcRRh0v9U"
GDOCS_BIN = "/google/bin/releases/gemini-agents-gdocs/gdocs"
ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "src" / "data" / "vol1Book.json"
BOOK_ASSETS_DIR = ROOT / "protected_media" / "book" / "vol-1"

BESPOKE_PLATES: dict[str, dict[str, Any]] = {
    "t.4vn66in5mtzb": {
        "type": "figure",
        "src": "/book/vol-1/plate-ch4-strikes-bridges.webp",
        "alt": "Scientific Kinetic Summation Strikes and Bridge Mechanics Plate",
        "caption": "QMMA Illustrated Plate — Chapter 4: Kinetic Summation (Jee Ng Ma + Ping Choi), Ga Kiu Roof Frame & Mook Sau Bridge Alignment",
        "bespokePlate": True,
    },
    "t.1n9ac6ma6r2p": {
        "type": "figure",
        "src": "/book/vol-1/plate-ch5-haptics-gates.webp",
        "alt": "4-Gate Defensive Quadrant Geometry and Haptic Ting Jin Plate",
        "caption": "QMMA Illustrated Plate — Chapter 5: The 4 Defensive Quadrants, Quiet Eye Gaze Window & Say Fong Kiu Sau 70 ms Tactile Feedback",
        "bespokePlate": True,
    },
    "t.x6bmgzt6wkn8": {
        "type": "figure",
        "src": "/book/vol-1/plate-ch9-recovery-readiness.webp",
        "alt": "Off-Mat Autonomic Recovery, Sleep Architecture and Tendon Fuel Plate",
        "caption": "QMMA Illustrated Plate — Chapter 9: 1:2 Physiological Sigh, NREM Stage 2 Sleep Spindle Consolidation, Zone-2 & Collagen Timing",
        "bespokePlate": True,
    },
}

# Google Docs NamedStyleType enum values in Stubby dump
NAMED_STYLE_HEADING = {
    2: (1, True),   # TITLE / SUBTITLE-ish
    3: (1, False),  # HEADING_1
    4: (2, False),  # HEADING_2
    5: (3, False),  # HEADING_3
    6: (4, False),  # HEADING_4
    7: (5, False),  # HEADING_5
    8: (6, False),  # HEADING_6
}


def _flatten_tabs(
    tabs: list[dict[str, Any]], parent_id: str | None = None
) -> list[tuple[dict[str, Any], str | None, bool]]:
  out: list[tuple[dict[str, Any], str | None, bool]] = []
  for t in tabs:
    tp = t.get("tab_properties") or {}
    tid = str(tp.get("tab_id") or "").strip() or None
    out.append((t, parent_id, parent_id is not None))
    out.extend(_flatten_tabs(t.get("child_tabs") or [], parent_id=tid))
  return out


_CH_NUM_RE = re.compile(r"^(?:Ch\s+)?([1-9])(?:[:.]|\b)")
_NS_CODE_RE = re.compile(r"\bNS-(?:0[1-9]|[12]\d|3[0-6])\b")


def _infer_audio_overview_id(title: str, parent_title: str | None) -> str | None:
  for candidate in (title, parent_title or ""):
    m = _CH_NUM_RE.match(candidate.strip())
    if m:
      return f"AUDIO_0{m.group(1)}"
  return None


def _extract_linked_techniques(title: str, blocks: list[dict[str, Any]]) -> list[str]:
  texts: list[str] = [title]
  for blk in blocks:
    btype = blk.get("type")
    if btype in ("heading", "paragraph"):
      for r in blk.get("runs") or []:
        texts.append(str(r.get("text") or ""))
    elif btype == "list":
      for item in blk.get("items") or []:
        for r in item.get("runs") or []:
          texts.append(str(r.get("text") or ""))
    elif btype == "table":
      for row in blk.get("rows") or []:
        for cell in row:
          for para in cell:
            for r in para.get("runs") or []:
              texts.append(str(r.get("text") or ""))
  matches = _NS_CODE_RE.findall(" ".join(texts))
  return sorted(set(matches))


def _is_true(obj: Any) -> bool:
  if isinstance(obj, bool):
    return obj
  if isinstance(obj, dict):
    return bool(obj.get("value", False))
  return False


def _parse_runs_and_figures(
    elements: list[dict[str, Any]],
    tab_title: str,
    fig_counter: list[int],
    positioned_ids: list[str] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
  runs: list[dict[str, Any]] = []
  figures: list[dict[str, Any]] = []

  for el in elements:
    ec = el.get("Content") or {}
    if "TextRun" in ec:
      tr = ec["TextRun"]
      text = (tr.get("content") or "").replace("\r", "").rstrip("\n")
      if not text:
        continue
      ts = tr.get("text_style") or {}
      run: dict[str, Any] = {"text": text}
      if _is_true(ts.get("bold")):
        run["bold"] = True
      if _is_true(ts.get("italic")):
        run["italic"] = True
      if _is_true(ts.get("underline")):
        run["underline"] = True
      link = ts.get("link") or {}
      dest = link.get("Destination") or {}
      if dest.get("TabId"):
        run["tabRef"] = dest["TabId"]
      elif dest.get("Url") or link.get("url"):
        run["href"] = dest.get("Url") or link.get("url")
      runs.append(run)
    elif "InlineObjectElement" in ec:
      oid = (ec["InlineObjectElement"].get("inline_object_id") or "").strip()
      if oid:
        fname = oid.replace(".", "-") + ".webp"
        if (BOOK_ASSETS_DIR / fname).is_file():
          fig_counter[0] += 1
          figures.append({
              "type": "figure",
              "src": f"/book/vol-1/{fname}",
              "alt": f"{tab_title} — Figure {fig_counter[0]}",
              "caption": "",
              "bespokePlate": False,
          })
  for pid in positioned_ids or []:
    oid = str(pid or "").strip()
    if oid:
      fname = oid.replace(".", "-") + ".webp"
      if (BOOK_ASSETS_DIR / fname).is_file():
        fig_counter[0] += 1
        figures.append({
            "type": "figure",
            "src": f"/book/vol-1/{fname}",
            "alt": f"{tab_title} — Figure {fig_counter[0]}",
            "caption": "",
            "bespokePlate": False,
        })
  return runs, figures


def _is_ordered_list(lists_map: dict[str, Any], list_id: str, level: int) -> bool:
  info = lists_map.get(list_id) or {}
  levels = (info.get("list_properties") or {}).get("nesting_levels") or []
  if level < len(levels):
    gk = levels[level].get("GlyphKind") or {}
    # GlyphType 2 = DECIMAL, 3 = ZERO_DECIMAL, 4 = UPPER_ALPHA, etc.; 0/1/bullet = unordered
    if "GlyphType" in gk and int(gk["GlyphType"]) not in (0, 1):
      return True
    gf = str(levels[level].get("glyph_format") or "")
    if "%0" in gf:
      return True
  return False


def compile_book(stub: dict[str, Any]) -> dict[str, Any]:
  flat_tabs = _flatten_tabs(stub.get("tabs") or [])
  title_by_tab_id: dict[str, str] = {}
  for t, _pid, _is_sub in flat_tabs:
    tp = t.get("tab_properties") or {}
    tid = str(tp.get("tab_id") or "").strip()
    if tid:
      title_by_tab_id[tid] = str(tp.get("title") or "").strip()

  chapters: list[dict[str, Any]] = []

  for t, parent_id, is_subtab in flat_tabs:
    tp = t.get("tab_properties") or {}
    tab_id = str(tp.get("tab_id") or "").strip()
    title = str(tp.get("title") or "").strip()
    dt = (t.get("Content") or {}).get("DocumentTab") or {}
    lists_map = dt.get("lists") or {}
    body_content = (dt.get("body") or {}).get("content") or []

    blocks: list[dict[str, Any]] = []
    fig_counter = [0]
    pending_list: dict[str, Any] | None = None

    def flush_list() -> None:
      nonlocal pending_list
      if pending_list is not None:
        blocks.append(pending_list)
        pending_list = None

    for item in body_content:
      c = item.get("Content") or {}
      if "Paragraph" in c:
        p = c["Paragraph"]
        ps = p.get("paragraph_style") or {}
        runs, figures = _parse_runs_and_figures(
            p.get("elements") or [], title, fig_counter, p.get("positioned_object_ids")
        )

        if "bullet" in p:
          b = p["bullet"]
          list_id = str(b.get("list_id") or "")
          level = int(b.get("nesting_level") or 0)
          ordered = _is_ordered_list(lists_map, list_id, level)
          if runs:
            if pending_list is None or pending_list.get("_list_id") != list_id:
              flush_list()
              pending_list = {
                  "type": "list",
                  "ordered": ordered,
                  "items": [],
                  "_list_id": list_id,
              }
            pending_list["items"].append({"level": level, "runs": runs})
          for fig in figures:
            flush_list()
            blocks.append(fig)
          continue

        flush_list()
        nst = ps.get("named_style_type")
        if nst in NAMED_STYLE_HEADING and runs:
          lvl, is_sub = NAMED_STYLE_HEADING[nst]
          blk: dict[str, Any] = {
              "type": "heading",
              "level": lvl,
              "isSubtitle": is_sub,
              "runs": runs,
          }
          if ps.get("heading_id"):
            blk["id"] = ps["heading_id"]
          blocks.append(blk)
          for fig in figures:
            blocks.append(fig)
        else:
          if runs:
            blocks.append({"type": "paragraph", "runs": runs})
          for fig in figures:
            blocks.append(fig)

      elif "Table" in c:
        flush_list()
        tbl = c["Table"]
        rows_out: list[list[list[dict[str, Any]]]] = []
        for tr in tbl.get("table_rows") or []:
          row_cells: list[list[dict[str, Any]]] = []
          for cell in tr.get("table_cells") or []:
            cell_paras: list[dict[str, Any]] = []
            for ci in cell.get("content") or []:
              cp = (ci.get("Content") or {}).get("Paragraph")
              if not cp:
                continue
              runs, figures = _parse_runs_and_figures(
                  cp.get("elements") or [], title, fig_counter, cp.get("positioned_object_ids")
              )
              if runs or figures:
                entry: dict[str, Any] = {"runs": runs}
                if figures:
                  entry["figures"] = figures
                cell_paras.append(entry)
            row_cells.append(cell_paras)
          rows_out.append(row_cells)
        blocks.append({"type": "table", "rows": rows_out})

    flush_list()
    for blk in blocks:
      blk.pop("_list_id", None)

    if tab_id in BESPOKE_PLATES:
      blocks.append(BESPOKE_PLATES[tab_id])

    parent_title = title_by_tab_id.get(parent_id) if parent_id else None
    audio_overview_id = _infer_audio_overview_id(title, parent_title)
    linked_techniques = _extract_linked_techniques(title, blocks)

    chapters.append({
        "tabId": tab_id,
        "parentId": parent_id,
        "isSubtab": is_subtab,
        "title": title,
        "audioOverviewId": audio_overview_id,
        "linkedTechniques": linked_techniques,
        "blocks": blocks,
    })

  return {
      "version": "vol-1-no-sash-v1",
      "bookTitle": "Southern Shaolin Hung Gar Kung Fu · Volume 1",
      "subtitle": "The Scientific Paradigm, No Sash Fundamentals & Lau Gar Kuen",
      "author": "Shifu Michael S. Quam, AMBCI",
      "chapters": chapters,
  }


def main(argv: list[str] | None = None) -> int:
  parser = argparse.ArgumentParser(description="Export Vol 1 Google Doc -> src/data/vol1Book.json")
  parser.add_argument("--input", default="", help="Optional path to saved gdocs dump-stubby JSON")
  parser.add_argument("--out", default=str(OUT_JSON), help="Output JSON path")
  args = parser.parse_args(argv)

  if args.input:
    stub = json.loads(Path(args.input).read_text(encoding="utf-8"))
  else:
    res = subprocess.run(
        [GDOCS_BIN, "readonly", "dump-stubby", VOL1_DOC_ID, "--json"],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if res.returncode != 0:
      print(f"gdocs dump-stubby failed: {res.stderr[:400]}", file=sys.stderr)
      return 1
    stub = json.loads(res.stdout)

  book = compile_book(stub)
  out_path = Path(args.out)
  out_path.parent.mkdir(parents=True, exist_ok=True)
  out_path.write_text(json.dumps(book, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
  print(f"Exported {len(book['chapters'])} chapters -> {out_path}")
  return 0


if __name__ == "__main__":
  sys.exit(main())
