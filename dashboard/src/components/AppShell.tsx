import DashboardRoundedIcon from "@mui/icons-material/DashboardRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import ManageAccountsRoundedIcon from "@mui/icons-material/ManageAccountsRounded";
import MenuRoundedIcon from "@mui/icons-material/MenuRounded";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import DarkModeRoundedIcon from "@mui/icons-material/DarkModeRounded";
import LightModeRoundedIcon from "@mui/icons-material/LightModeRounded";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { useState, type ReactNode } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useThemeMode } from "../ThemeModeContext";

const DRAWER_WIDTH = 228;

interface NavItem {
  label: string;
  path: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { label: "总览", path: "/", icon: <DashboardRoundedIcon fontSize="small" /> },
  { label: "角色", path: "/roles", icon: <ManageAccountsRoundedIcon fontSize="small" /> },
  { label: "签到记录", path: "/runs", icon: <HistoryRoundedIcon fontSize="small" /> },
  { label: "云端数据", path: "/data", icon: <CloudUploadRoundedIcon fontSize="small" /> },
  { label: "设置", path: "/settings", icon: <SettingsRoundedIcon fontSize="small" /> },
];

export function AppShell() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { mode, toggleMode } = useThemeMode();

  const drawerContent = (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Box sx={{ px: 2, py: 1.75 }}>
        <Typography
          variant="overline"
          sx={{ letterSpacing: "0.14em", color: "primary.main", fontWeight: 700 }}
        >
          ENDPROTOCOL
        </Typography>
        <Typography variant="h2" sx={{ lineHeight: 1.2 }}>
          云端签到
        </Typography>
      </Box>
      <Divider />
      <List component="nav" aria-label="主导航" sx={{ px: 1, py: 1 }}>
        {NAV_ITEMS.map((item) => {
          const selected =
            item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path);
          return (
            <ListItemButton
              key={item.path}
              selected={selected}
              onClick={() => {
                navigate(item.path);
                setMobileOpen(false);
              }}
              sx={{
                borderRadius: 1.5,
                mb: 0.25,
                "&.Mui-selected": {
                  backgroundColor: "action.selected",
                  color: "primary.main",
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 34, color: selected ? "primary.main" : "inherit" }}>
                {item.icon}
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                slotProps={{ primary: { fontSize: "0.875rem", fontWeight: selected ? 700 : 500 } }}
              />
            </ListItemButton>
          );
        })}
      </List>
      <Box sx={{ flexGrow: 1 }} />
      <Box sx={{ p: 2, borderTop: 1, borderColor: "divider" }}>
        {user ? (
          <Stack spacing={1}>
            <Typography variant="caption" color="text.secondary">
              云端数据
            </Typography>
            {user.consentGranted && user.dataUploadedAt ? (
              <>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  <Chip size="small" variant="outlined" label={`${user.accountCount} 账号`} />
                  <Chip size="small" variant="outlined" label={`${user.roleCount} 角色`} />
                </Stack>
                <Chip
                  size="small"
                  color={user.cloudEnabled ? "success" : "default"}
                  variant={user.cloudEnabled ? "filled" : "outlined"}
                  label={user.cloudEnabled ? "定时签到已开启" : "定时签到已关闭"}
                />
              </>
            ) : (
              <Typography variant="body2" color="warning.main">
                尚未上传数据
              </Typography>
            )}
          </Stack>
        ) : null}
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="fixed"
        sx={{
          width: isDesktop ? `calc(100% - ${DRAWER_WIDTH}px)` : "100%",
          ml: isDesktop ? `${DRAWER_WIDTH}px` : 0,
          zIndex: (t) => t.zIndex.drawer + 1,
        }}
      >
        <Toolbar sx={{ minHeight: 56, gap: 1 }}>
          {!isDesktop ? (
            <IconButton
              edge="start"
              aria-label="打开导航"
              onClick={() => setMobileOpen(true)}
              size="small"
            >
              <MenuRoundedIcon />
            </IconButton>
          ) : null}
          <Typography variant="h2" sx={{ flexGrow: 1, fontSize: "0.95rem" }}>
            EndProtocol Cloud
          </Typography>
          {user ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ display: { xs: "none", sm: "block" }, maxWidth: 220 }}
              noWrap
            >
              {user.displayName || user.email}
            </Typography>
          ) : null}
          <Tooltip title={mode === "dark" ? "切换浅色主题" : "切换深色主题"}>
            <IconButton size="small" aria-label="切换主题" onClick={toggleMode}>
              {mode === "dark" ? (
                <LightModeRoundedIcon fontSize="small" />
              ) : (
                <DarkModeRoundedIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
          <Tooltip title="退出登录">
            <IconButton
              size="small"
              aria-label="退出登录"
              onClick={() => {
                void signOut();
              }}
            >
              <LogoutRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      {isDesktop ? (
        <Drawer
          variant="permanent"
          sx={{
            width: DRAWER_WIDTH,
            flexShrink: 0,
            "& .MuiDrawer-paper": {
              width: DRAWER_WIDTH,
              boxSizing: "border-box",
              top: 56,
              height: "calc(100% - 56px)",
            },
          }}
          open
        >
          {drawerContent}
        </Drawer>
      ) : (
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ "& .MuiDrawer-paper": { width: DRAWER_WIDTH, boxSizing: "border-box" } }}
        >
          {drawerContent}
        </Drawer>
      )}

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          mt: "56px",
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
        }}
      >
        <Box sx={{ maxWidth: 1440, mx: "auto", px: { xs: 1.5, sm: 2.5, lg: 3 }, py: { xs: 2, md: 2.5 } }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
