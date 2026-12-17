// Flag uiSurfaceParam (off by default): send the interface label that some
// events carry as `source` ("editor", "icon_page", "toolbar", "hero") as
// `source_surface` instead, the parameter of the "Source surface" custom
// dimension already registered in the Fluent GA4 property. `source` is also
// the name of a traffic-source field, and the label is what GA4 reports as
// "editor / (not set)" and similar rows. Only the
// parameter name changes; event names and other parameters stay as they are,
// and no event is sent twice.
export function withUiSurface(params, enabled) {
  if (!enabled || !params || !("source" in params)) return params;
  const { source, ...rest } = params;
  return { ...rest, source_surface: source };
}
