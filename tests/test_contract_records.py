"""Business Phase 1: the records and report shapes are the same on both sides of the wire."""

from __future__ import annotations

import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

ENUMS = (
    "RecordKind",
    "RecordBy",
    "TrackVerdict",
    "AgreementState",
    "SunoPlan",
    "ThreadChannel",
    "RenderState",
    "BlockKind",
    "BindingAgg",
    "OriginKind",
    "QuantityUnit",
    "BlockMade",
    "ReportSaved",
    "PatternFit",
    # Figures in panels.
    "FindingHolds",
    "GraphNodeState",
    "EventStatus",
    "RsvpAnswer",
)
SHAPES = (
    "CreatorBody",
    "TrackBody",
    "ThreadBody",
    "AgreementBody",
    "FileRecordBody",
    "RenderBody",
    "ReleaseBody",
    "StatBody",
    "EventBody",
    "RsvpBody",
    "NoteBody",
    "Money",
    "RecordOrigin",
    "RecordItem",
    "RecordList",
    "RecordPutBody",
    "TrackVerdictBody",
    "KindsBody",
    "MayRender",
    "Binding",
    "Block",
    "ReportSpec",
    "SeriesPoint",
    "StageCount",
    "BlockValue",
    "ReportView",
    "PinsBody",
    "ReportRejection",
    "ReportRejectionList",
    "HostFigure",
    "HostBlock",
    "HostProject",
    "HostView",
    "HostReport",
    "SpaceSummary",
    # ADR 0045: versions, reuse, the person's edit, patterns and a forgotten source.
    "ReportReuse",
    "ReportVersion",
    "ReportVersionList",
    "ReportEditBody",
    "ComposeBody",
    "ReportPattern",
    "ReportPatternList",
    "ForgetSourceBody",
    "SourceForgotten",
    # ADR 0046: uncertainty, computed.
    "RangeValue",
    "BinCount",
    "SideCost",
    # A reply's part pinned, the layouts export, what a host may see, and plain leases.
    "PinPartBody",
    "LayoutsManifest",
    "LayoutsPreferences",
    "ProjectLayout",
    "LayoutsExport",
    "HostShare",
    "HostShareBody",
    "McpLease",
    "PlainLease",
    "PlainLeaseList",
    # The records behind a figure (ADR 0093).
    "EvidenceBody",
    "EvidenceItem",
    "Evidence",
    # Figures in panels: what the records keep for them, and what each new part's value holds.
    "RequestBody",
    "CommitmentBody",
    "FindingBody",
    "TrendRow",
    "GraphNode",
    "GraphEdge",
    "GraphValue",
    "GaugeValue",
    "MatrixCell",
    "MatrixValue",
    "MapPlace",
    "MapValue",
    "GalleryFrame",
    "GalleryValue",
)
CAPS = ("RECORDS_PAGE_MAX", "BLOCKS_MAX", "REPORT_TITLE_MAX", "CALLOUT_MAX", "RECOMPOSE_MIN_S", "VOCAB")
CAPS += ("QUESTION_MAX", "REJECTIONS_KEPT", "VERSIONS_KEPT", "BINS_MAX", "BINS_DEFAULT", "SIDES_MAX")
CAPS += ("LAYOUTS_SCHEMA", "EVIDENCE_MAX")
CAPS += ("TREND_ROWS_MAX", "GRAPH_NODES_MAX", "MATRIX_SOURCES_MAX", "MATRIX_CLAIMS_MAX", "PLACES_MAX")
CAPS += ("FRAMES_MAX",)


def test_record_enums_match() -> None:
    for name in ENUMS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name


def test_record_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_record_caps_match() -> None:
    import re

    for cap in CAPS:
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap


def test_record_list_envelope() -> None:
    # ADR 0050: beside the rows, the project's revision they were read at.
    assert list(contracts.RecordList.__annotations__) == ["records", "region_rev"]


def test_record_actions() -> None:
    # The class is the floor: record_put of a non-find kind files a card (athena.records).
    assert contracts.CATALOG["record_list"] == contracts.CATALOG["record_put"] == "auto"
