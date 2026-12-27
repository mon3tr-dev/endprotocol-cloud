import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import type { ReactNode } from "react";
import { formatApiError } from "../api";

export function ErrorAlert({
  error,
  title = "加载失败",
  onRetry,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}) {
  return (
    <Alert
      severity="error"
      action={
        onRetry ? (
          <Button color="inherit" size="small" startIcon={<RefreshRoundedIcon />} onClick={onRetry}>
            重试
          </Button>
        ) : undefined
      }
    >
      <AlertTitle>{title}</AlertTitle>
      {formatApiError(error)}
    </Alert>
  );
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <Stack spacing={1.25} aria-label="加载中" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} variant="rounded" height={38} />
      ))}
    </Stack>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Stack
      alignItems="center"
      justifyContent="center"
      spacing={1}
      sx={{ py: 6, px: 2, textAlign: "center", color: "text.secondary" }}
    >
      {icon}
      <Typography variant="h3" color="text.primary">
        {title}
      </Typography>
      {description ? (
        <Typography variant="body2" sx={{ maxWidth: 520 }}>
          {description}
        </Typography>
      ) : null}
      {action ? <Box sx={{ pt: 1 }}>{action}</Box> : null}
    </Stack>
  );
}

export function LastUpdated({ label = "最后更新", at }: { label?: string; at: Date | null }) {
  return (
    <Typography variant="caption" color="text.secondary" component="span">
      {label}：{" "}
      {at
        ? new Intl.DateTimeFormat("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }).format(at)
        : "—"}
    </Typography>
  );
}
