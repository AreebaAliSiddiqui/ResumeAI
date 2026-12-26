"""Turns Pydantic models into the JSON Schema subset that all providers accept."""

from collections.abc import Collection
from typing import Any

from pydantic import BaseModel

# Not supported by every provider. The reply is validated against the full model anyway.
_DROPPED = frozenset(
    "title default minLength maxLength minimum maximum exclusiveMinimum exclusiveMaximum pattern "
    "format minItems maxItems uniqueItems".split()
)


def strict_schema(model: type[BaseModel], omit: Collection[str] = ()) -> dict[str, Any]:
    """Every property is required and no others are allowed, as strict mode demands.

    ``omit`` names properties that the model should not fill in, such as generated ids.
    """
    schema = model.model_json_schema()
    definitions = schema.pop("$defs", {})

    def convert(node: Any) -> Any:
        if isinstance(node, list):
            return [convert(item) for item in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return convert(definitions[node["$ref"].rsplit("/", 1)[-1]])
        if "properties" in node:
            properties = {
                name: convert(child)
                for name, child in node["properties"].items()
                if name not in omit
            }
            result = {
                "type": "object",
                "properties": properties,
                "required": list(properties),
                "additionalProperties": False,
            }
            return result | ({"description": node["description"]} if "description" in node else {})
        return {key: convert(child) for key, child in node.items() if key not in _DROPPED}

    converted: dict[str, Any] = convert(schema)
    return converted
