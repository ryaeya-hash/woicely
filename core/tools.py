"""Shared tool specification type for agent-declared tools."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel


@dataclass(frozen=True)
class ToolSpec:
    """Declarative definition for an agent tool exposed to Gemini.

    Attributes:
        name: Unique snake_case identifier matching the agent's manifest tools list.
        description: Clear description shown to the LLM for tool selection.
        parameters: Pydantic BaseModel subclass defining and validating arguments.
        handler: Callable receiving (validated_args, user_id) and returning JSON-safe data.
        requires_confirmation: Must be True for any write/send tool; False only for read-only tools.
        title: Optional human-friendly title for the UI confirmation card.
    """

    name: str
    description: str
    parameters: type[BaseModel]
    handler: Callable[[Any, int], Any]
    requires_confirmation: bool = True
    title: str | None = None

    @property
    def display_title(self) -> str:
        """Return a clean human-readable title for confirmation UI."""
        if self.title and self.title.strip():
            return self.title.strip()
        return self.name.replace("_", " ").strip().capitalize()
