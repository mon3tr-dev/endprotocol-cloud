import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import DoneAllRoundedIcon from "@mui/icons-material/DoneAllRounded";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import RadioButtonUncheckedRoundedIcon from "@mui/icons-material/RadioButtonUncheckedRounded";
import SkipNextRoundedIcon from "@mui/icons-material/SkipNextRounded";
import SyncRoundedIcon from "@mui/icons-material/SyncRounded";
import Chip from "@mui/material/Chip";
import type { ReactElement } from "react";
import type { CheckinStatus, RunStatus } from "../types";

type StatusValue = CheckinStatus | RunStatus | "never" | null | undefined;

type ChipColor = "default" | "success" | "info" | "error" | "warning" | "primary";

interface StatusMeta {
  label: string;
  color: ChipColor;
  icon: ReactElement;
}

const iconSx = { fontSize: 15 };

function metaFor(status: StatusValue): StatusMeta {
  switch (status) {
    case "success":
    case "completed":
      return { label: status === "completed" ? "已完成" : "成功", color: "success", icon: <CheckCircleRoundedIcon sx={iconSx} /> };
    case "already_signed":
      return { label: "已签到", color: "info", icon: <DoneAllRoundedIcon sx={iconSx} /> };
    case "failed":
      return { label: "失败", color: "error", icon: <ErrorRoundedIcon sx={iconSx} /> };
    case "running":
      return {
        label: "运行中",
        color: "info",
        icon: <SyncRoundedIcon sx={{ ...iconSx, animation: "spin 1.4s linear infinite", "@keyframes spin": { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } }, "@media (prefers-reduced-motion: reduce)": { animation: "none" } }} />,
      };
    case "skipped":
      return { label: "已跳过", color: "warning", icon: <SkipNextRoundedIcon sx={iconSx} /> };
    default:
      return { label: "未签到", color: "default", icon: <RadioButtonUncheckedRoundedIcon sx={iconSx} /> };
  }
}

export function StatusChip({
  status,
  size = "small",
}: {
  status: StatusValue;
  size?: "small" | "medium";
}) {
  const meta = metaFor(status);
  return (
    <Chip
      size={size}
      variant="outlined"
      color={meta.color}
      icon={meta.icon}
      label={meta.label}
      sx={{ height: size === "small" ? 24 : 30 }}
    />
  );
}
