"""Resume templates and the design settings users can change."""

from dataclasses import asdict, dataclass

from resumeai_api.schemas.resume import Density, FontPair, PageSize, ResumeStyle

CSS_PX_PER_MM = 96 / 25.4
PAGE_SIZES_MM: dict[PageSize, tuple[float, float]] = {
    "A4": (210.0, 297.0),
    "Letter": (215.9, 279.4),
}


@dataclass(frozen=True)
class Font:
    """A bundled web font and the common Office font that stands in for it in DOCX files."""

    family: str
    file_stem: str
    fallback: str
    docx_family: str


INTER = Font("Inter", "inter", "Arial, sans-serif", "Arial")
SOURCE_SANS = Font("Source Sans 3", "source-sans-3", "Arial, sans-serif", "Calibri")
SOURCE_SERIF = Font("Source Serif 4", "source-serif-4", "Georgia, serif", "Cambria")
LORA = Font("Lora", "lora", "Georgia, serif", "Georgia")

# (headings, body)
FONT_PAIRS: dict[FontPair, tuple[Font, Font]] = {
    "inter": (INTER, INTER),
    "source-sans": (SOURCE_SANS, SOURCE_SANS),
    "source-serif": (SOURCE_SERIF, SOURCE_SERIF),
    "lora-source-sans": (LORA, SOURCE_SANS),
}


@dataclass(frozen=True)
class DensitySettings:
    font_pt: float
    line_height: float
    margin_mm: float
    section_gap_pt: float


DENSITIES: dict[Density, DensitySettings] = {
    "compact": DensitySettings(9.0, 1.3, 12.0, 8.0),
    "comfortable": DensitySettings(10.0, 1.42, 16.0, 12.0),
    "spacious": DensitySettings(11.0, 1.55, 20.0, 16.0),
}


@dataclass(frozen=True)
class TemplateDesign:
    slug: str
    accent: str
    font_pair: FontPair


TEMPLATES: dict[str, TemplateDesign] = {
    design.slug: design
    for design in (
        TemplateDesign("clean-classic", "#164534", "inter"),
        TemplateDesign("modern-minimal", "#202820", "source-sans"),
        TemplateDesign("executive-serif", "#101A16", "source-serif"),
        TemplateDesign("compact-professional", "#1D4E89", "source-sans"),
        TemplateDesign("bold-accent", "#9A3412", "lora-source-sans"),
    )
}
DEFAULT_TEMPLATE = "clean-classic"


@dataclass(frozen=True)
class ResolvedStyle:
    """A template's defaults combined with the user's choices, ready for any output format."""

    template: str
    accent: str
    font_pair: FontPair
    page_size: PageSize
    page_width_mm: float
    page_height_mm: float
    margin_mm: float
    font_pt: float
    line_height: float
    section_gap_pt: float
    docx_heading_font: str
    docx_body_font: str

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


def resolve_style(template_slug: str | None, style: ResumeStyle) -> ResolvedStyle:
    """Combine the template's defaults with the user's choices."""
    design = TEMPLATES.get(template_slug or "", TEMPLATES[DEFAULT_TEMPLATE])
    font_pair = style.fontPair or design.font_pair
    heading, body = FONT_PAIRS[font_pair]
    density = DENSITIES[style.density]
    width, height = PAGE_SIZES_MM[style.pageSize]
    return ResolvedStyle(
        template=design.slug,
        accent=style.accentColor or design.accent,
        font_pair=font_pair,
        page_size=style.pageSize,
        page_width_mm=width,
        page_height_mm=height,
        margin_mm=density.margin_mm,
        font_pt=density.font_pt,
        line_height=density.line_height,
        section_gap_pt=density.section_gap_pt,
        docx_heading_font=heading.docx_family,
        docx_body_font=body.docx_family,
    )
