# Festival appearance

Edit [`app/src/theme/festivalAppearance.ts`](../app/src/theme/festivalAppearance.ts) to select the APK’s `defaultTheme`. The bundled IDs are `isekai-shift`, `asec-classic`, and `circuit`. The festival identity, the header branding options, and the Developer’s Log configuration are independent settings in the same file. Both managed modes install the same APK and use the same embedded defaults.

The web build compiles the same presets and assets. Rebuild it with `Invoke-Asec.ps1 -Environment testing -Action BuildWeb` after changing festival appearance. Browser appearance preferences are stored per browser installation. The Android appearance preference remains on the handset.

People can preview and choose a bundled preset in **Settings → Appearance**. Their choice is stored locally on the device and survives sign-out and restart. **Reset to festival default** clears that choice. If a stored or configured ID is unavailable, the app uses ASEC Classic.

## Define and register a preset

[`app/src/theme/tokens.ts`](../app/src/theme/tokens.ts) defines `ThemeSchema` version `1`, the bundled presets, and runtime validation. Put a new preset after the Classic definition and before the registry. This example inherits every required field and customizes the appearance using the existing assets and renderer.

```ts
const exampleFestival: ThemeSchema = {
  ...classic,
  id: 'example-festival',
  name: 'Example Festival',
  colors: {
    ...classic.colors,
    primary: '#334155',
    primaryLight: '#E2E8F0',
    focus: '#334155',
  },
  decoration: 'blueprint',
};
```

1. Add `exampleFestival` to the `themeRegistry` initializer. Add a validation and rendering assertion in the frontend theme tests.
2. For an emblem, put an appropriately licensed image in `app/assets/branding`, register its key in the schema and its resource in `ThemeDecoration`, and record its source and license in the change. Use the existing Isekai Shift emblem only with its existing project branding. The renderer uses the operating system’s system, serif, and monospace faces, so the bundled presets load offline without font downloads.
3. Run the app typecheck, lint, Jest suite and offline integration. Check the selector preview, then open Tasks, Team, Overview, Inbox, System, and Settings as applicable. Verify readability in daylight and darkness, wrapping at large text sizes, the visible selection indicator, and status labels alongside their colours.
4. Set `defaultTheme` to the registered ID if it should apply on first launch or after reset. Increment the Android release code above the last distributed build, then use the owner guide’s managed build command.

The schema’s surface roles are `surfaceMuted` for the app background, `surface` for standard content, `raised` for raised content, and `surfaceSubtle` for recessed content. Text, borders, focus, overlays, action colours, and status tones have separate roles. Font families use registered symbolic names. Sizes, weights and line heights are constrained, as are spacing, corners, border widths, elevations, shadows and motion duration. The bundled presets use static decoration and zero theme transition duration.

Isekai Shift and Circuit use the supplied core palettes. Additional tones were chosen from those core colours for contrast. Dark Isekai primary and danger buttons use `#150F1F` foreground text. Classic and Circuit use a white foreground on their filled primary and danger actions. Statuses also have text labels. The preset type contains only data and can be consumed by a platform-specific renderer.

## Developer’s Log

Edit `developersLog` in `festivalAppearance.ts` to enable or disable the feature, change the tap count, or maintain credits and optional theme-specific messages. The default trigger is seven taps on the version in Settings. Keep entries suitable for all app users and separate from operational and security messages.
