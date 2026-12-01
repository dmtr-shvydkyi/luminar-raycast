// Tools of Luminar Neo 1.29.1, read from the app's accessibility tree.
//
// Edit → Tools: `ax` is the suffix of the row's expand button identifier (`EditExpandButton_<ax>`).
// It is the internal filter class, so it doesn't depend on the interface language.
// `label` is the exact English label (with the superscript ᴬᴵ / ᴿᴬᵂ badge), used as a fallback.
//
// Edit → Extra: no identifiers, found by the English label only.

import { ToolTarget } from "./luminar";

export type Panel = "Tools" | "Extra";

export type LuminarTool = {
  id: string;
  /** Exact label in the Luminar UI */
  label: string;
  /** Section in the panel */
  section: string;
  panel: Panel;
  /** Suffix of EditExpandButton_… (Tools panel only) */
  ax?: string;
  keywords: string[];
};

const make =
  (panel: Panel) =>
  (section: string, label: string, ax: string | undefined, keywords: string[] = []): LuminarTool => ({
    id: `${panel}-${label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    label,
    section,
    panel,
    ax,
    keywords,
  });

const t = make("Tools");
const x = (section: string, label: string, keywords: string[] = []) =>
  make("Extra")(section, label, undefined, keywords);

export const TOOLS: LuminarTool[] = [
  t("Tools", "Layer Properties", "MPLayerProperties", ["opacity", "blend mode", "layer"]),
  t("Tools", "Crop ᴬᴵ", "MPCropToolFilter", ["rotate", "straighten", "perspective", "transform", "aspect ratio"]),

  t("Image Quality", "Noiseless ᴿᴬᵂ", "DenoiseAI", ["noise", "denoise", "raw"]),
  t("Image Quality", "Supersharp ᴬᴵ", "DeblurAI", ["blur", "sharpen", "motion blur", "deblur"]),

  t("Essentials", "Develop ᴿᴬᵂ", "DefaultEffects", [
    "raw",
    "exposure",
    "white balance",
    "temperature",
    "tint",
    "hsl",
    "curves",
  ]),
  t("Essentials", "Enhance", "AIEnhanceAdjustmentLayer", ["accent", "sky enhancer", "auto", "enhance ai"]),
  t("Essentials", "Erase", "ERASE", ["remove", "object", "dust", "spots", "wires", "powerlines"]),
  t("Essentials", "Structure ᴬᴵ", "AIStructureEffect", ["clarity", "detail", "texture"]),
  t("Essentials", "Color", "ExtendedColorAdjustmentLayer", ["saturation", "vibrance", "hue", "cast", "hsl"]),
  t("Essentials", "Black & White", "BWChannels_v1_Effect", ["bw", "monochrome", "b&w", "grayscale"]),
  t("Essentials", "Details", "DetailsEnhancerAdjustmentLayer", ["sharpen", "sharpness"]),
  t("Essentials", "Denoise", "DenoiseLaplacianEffect", ["noise", "grain"]),
  t("Essentials", "Vignette", "VignetteAdjustmentLayer", ["edges", "darken"]),

  t("Landscape", "Sky ᴬᴵ", "SkyReplacementAdjustmentLayer", ["sky replacement", "replace sky", "clouds"]),
  t("Landscape", "Sunrays", "SunLightRaysAdjustmentLayer", ["sun", "rays"]),
  t("Landscape", "Twilight Enhancer ᴬᴵ", "BlueHourEffect", ["night", "evening", "sunset", "blue hour"]),
  t("Landscape", "Atmosphere", "AIFogEffect", ["fog", "mist", "haze"]),
  t("Landscape", "Landscape", "LandscapeEnhancerAdjustmentLayer", ["golden hour", "foliage", "dehaze"]),
  t("Landscape", "Water Enhancer ᴬᴵ", "WaterAIEffect", ["water", "sea", "lake"]),

  t("Creative", "Light Depth", "DepthVolumeEffect", ["depth", "light", "relight"]),
  t("Creative", "Color Transfer", "ColorTransferEffect", ["reference", "match color"]),
  t("Creative", "Magic Light ᴬᴵ", "MagicLightsEffect", ["lights", "starburst", "bokeh lights"]),
  t("Creative", "Dramatic", "ComplexBleachAdjustmentLayer", ["gritty", "cinematic"]),
  t("Creative", "Mood", "LUTMappingEffect", ["lut"]),
  t("Creative", "Toning", "ColorToningAdjustmentLayer", ["split toning", "tone"]),
  t("Creative", "Matte", "FadeEffect", ["film", "faded"]),
  t("Creative", "Neon & Glow", "NewNeonLightEffect", ["neon", "lights"]),
  t("Creative", "Mystical", "ImageRadianceAdjustmentLayer", ["dreamy"]),
  t("Creative", "Glow", "GlowOrtonAdjustmentLayer", ["soft", "orton"]),
  t("Creative", "Blur", "BlurEffect", ["soften"]),
  t("Creative", "Film Grain", "GrainNewAdjustmentLayer", ["grain", "analog"]),

  t("Portrait", "Studio Light", "AIFaceDepthEffect", ["light", "face light"]),
  t("Portrait", "Bokeh ᴬᴵ", "AIBokehNewEffect", ["portrait bokeh", "background blur", "depth"]),
  t("Portrait", "Face ᴬᴵ", "FaceEnhancer_vn0_EffectNew", ["eyes", "teeth", "slim face", "lips"]),
  t("Portrait", "Skin ᴬᴵ", "SkinSmoothEffect", ["retouch", "blemish", "shine"]),
  t("Portrait", "Body ᴬᴵ", "SlimPeople_vn0_Effect", ["slim", "shape", "waist"]),
  t("Portrait", "High Key", "HighKeyAdjustmentLayer", ["bright"]),

  t("Professional", "Supercontrast", "ProContrastAdjustmentLayer", ["contrast", "tonal"]),
  t("Professional", "Color Harmony", "ColorEnhancerAdjustmentLayer", ["split color", "brilliance"]),
  t("Professional", "Dodge & Burn", "DodgeAndBurnEffect", ["dodge", "burn", "lighten", "darken", "brush"]),
  t("Professional", "Clone", "CLONE", ["stamp", "clone stamp", "heal"]),

  x("Generative", "GenErase", ["generative erase", "remove", "object", "inpaint"]),
  x("Generative", "GenSwap", ["generative swap", "replace", "inpaint"]),
  x("Generative", "GenExpand", ["generative expand", "outpaint", "extend"]),
  x("Enhancement", "Upscale", ["resolution", "enlarge", "super resolution"]),
  x("Enhancement", "Restoration", ["restore", "old photo", "scratches"]),
  x("Merge", "HDR Merge", ["hdr", "bracket", "exposure merge"]),
  x("Merge", "Focus Stacking", ["focus", "macro", "stack"]),
  x("Merge", "Panorama Stitching", ["panorama", "pano", "stitch"]),
];

const BADGES = /\s*(ᴬᴵ|ᴿᴬᵂ)/g;

/** Plain title for Raycast, e.g. "Sky ᴬᴵ" → "Sky" (the badge is shown as a tag) */
export function displayName(tool: LuminarTool): string {
  return tool.label.replace(BADGES, "").trim();
}

export function badge(tool: LuminarTool): "AI" | "RAW" | undefined {
  if (tool.label.includes("ᴬᴵ")) return "AI";
  if (tool.label.includes("ᴿᴬᵂ")) return "RAW";
  return undefined;
}

// Icons: white, 80 px with the glyph ~58 px like in the app. File name = display name in kebab case.
/** Path of the tool's icon in assets/. */
export function iconAsset(tool: LuminarTool): string {
  const slug = displayName(tool)
    .toLowerCase()
    .replace(/\s*&\s*/g, "-")
    .replace(/\s+/g, "-");
  return `tools/${slug}.png`;
}

export function toolTarget(tool: LuminarTool): ToolTarget {
  const base = displayName(tool);
  const labels = [...new Set([tool.label, base])];
  if (!tool.ax) return { kind: "extra", labels };
  // Row header id when it isn't EditHeaderView_<Class>: the English name with the badge spelled out.
  const headerId = `Luminar.AdjustListHeaderView.${tool.label.replace("ᴬᴵ", "AI").replace("ᴿᴬᵂ", "RAW")}`;
  return { kind: "tool", axId: `EditExpandButton_${tool.ax}`, headerId, section: tool.section, labels };
}
