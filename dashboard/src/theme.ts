import { createTheme, type ThemeOptions } from "@mui/material/styles";

const sharedTypography: ThemeOptions["typography"] = {
  fontFamily:
    '"Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif',
  h1: { fontSize: "1.5rem", fontWeight: 650, letterSpacing: "-0.01em" },
  h2: { fontSize: "1.125rem", fontWeight: 650 },
  h3: { fontSize: "1rem", fontWeight: 600 },
  body2: { fontSize: "0.8125rem" },
  caption: { fontSize: "0.75rem" },
  button: { textTransform: "none", fontWeight: 600 },
};

const sharedComponents: ThemeOptions["components"] = {
  MuiButton: {
    defaultProps: { disableElevation: true },
    styleOverrides: { root: { borderRadius: 8 } },
  },
  MuiPaper: {
    styleOverrides: { root: { backgroundImage: "none" } },
  },
  MuiTableCell: {
    styleOverrides: {
      sizeSmall: { paddingTop: 6, paddingBottom: 6, paddingLeft: 10, paddingRight: 10 },
      head: { fontWeight: 650, whiteSpace: "nowrap" },
    },
  },
  MuiChip: {
    styleOverrides: { root: { fontWeight: 600 } },
  },
  MuiTooltip: {
    defaultProps: { arrow: true },
  },
  MuiDialog: {
    styleOverrides: { paper: { borderRadius: 12 } },
  },
};

export function buildTheme(mode: "dark" | "light") {
  const dark = mode === "dark";
  return createTheme({
    palette: {
      mode,
      primary: { main: dark ? "#3ddc97" : "#0b7a55", contrastText: dark ? "#04231a" : "#ffffff" },
      secondary: { main: dark ? "#7cb8ff" : "#2563eb" },
      background: {
        default: dark ? "#0b1117" : "#f3f5f7",
        paper: dark ? "#101922" : "#ffffff",
      },
      divider: dark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.12)",
      success: { main: dark ? "#4ade80" : "#15803d" },
      warning: { main: dark ? "#fbbf24" : "#b45309" },
      error: { main: dark ? "#f87171" : "#b91c1c" },
      info: { main: dark ? "#60a5fa" : "#1d4ed8" },
      text: {
        primary: dark ? "#e6edf3" : "#0f172a",
        secondary: dark ? "#94a3b8" : "#475569",
      },
    },
    typography: sharedTypography,
    components: {
      ...sharedComponents,
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: dark ? "#0e1620" : "#ffffff",
            color: dark ? "#e6edf3" : "#0f172a",
            borderBottom: `1px solid ${dark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.12)"}`,
            boxShadow: "none",
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: dark ? "#0c141d" : "#ffffff",
            borderRight: `1px solid ${dark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.12)"}`,
          },
        },
      },
      MuiOutlinedInput: {
        defaultProps: { size: "small" },
      },
      MuiTextField: {
        defaultProps: { size: "small" },
      },
      MuiTable: {
        defaultProps: { size: "small" },
      },
    },
  });
}
