// Flag uiSurfaceParam (off by default): send the interface label that some
// events carry as `source` ("editor", "icon_page", "toolbar", "hero") as
// `ui_surface` instead. `source` is also the name of a traffic-source field,
// and the label may be what GA4 reports as "editor / (not set)". Only the
// parameter name changes; event names and other parameters stay as they are,
// and no event is sent twice.
export function withUiSurface(params, enabled) {
  if (!enabled || !params || !("source" in params)) return params;
  const { source, ...rest } = params;
  return { ...rest, ui_surface: source };
}
