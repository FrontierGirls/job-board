"""Connector registry: sources.connector value -> Connector class."""

from __future__ import annotations

from .ats import AshbyConnector, GreenhouseConnector, LeverConnector, SmartRecruitersConnector
from .base import Connector, ConnectorConfigError, Context
from .remote_boards import (
    ArbeitnowConnector,
    HimalayasConnector,
    RemoteOkConnector,
    RemotiveConnector,
    WeWorkRemotelyConnector,
)
from .search_apis import AdzunaConnector, ReedConnector

REGISTRY: dict[str, type[Connector]] = {
    cls.name: cls
    for cls in (
        AdzunaConnector,
        ReedConnector,
        ArbeitnowConnector,
        HimalayasConnector,
        RemotiveConnector,
        RemoteOkConnector,
        WeWorkRemotelyConnector,
        GreenhouseConnector,
        LeverConnector,
        AshbyConnector,
        SmartRecruitersConnector,
    )
}

__all__ = ["REGISTRY", "Connector", "ConnectorConfigError", "Context"]
