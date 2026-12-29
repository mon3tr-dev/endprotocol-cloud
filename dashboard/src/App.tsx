import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./AuthContext";
import { GameProvider } from "./GameContext";
import { ProtectedRoute } from "./ProtectedRoute";
import { AppShell } from "./components/AppShell";
import {
  AdminAuditPage,
  AdminOverviewPage,
  AdminRolesPage,
  AdminRunsPage,
  AdminUsersPage,
} from "./pages/AdminPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AuthPage } from "./pages/AuthPage";
import { DataPage } from "./pages/DataPage";
import { GachaPage } from "./pages/GachaPage";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { GameDataLayout } from "./pages/game/GameDataLayout";
import {
  ActivitiesPage,
  BuildingPage,
  DomainPage,
  GameCharactersPage,
  GameOverviewPage,
  MedalsPage,
  RecruitmentPage,
  SpaceshipPage,
} from "./pages/game/GameSectionPages";
import { OverviewPage } from "./pages/OverviewPage";
import { RolesPage } from "./pages/RolesPage";
import { RunsPage } from "./pages/RunsPage";
import { SettingsPage } from "./pages/SettingsPage";

export default function App() {
  return (
    <AuthProvider>
      <GameProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route element={<ProtectedRoute />}>
              {/* 管理员面板：独立壳层与路由，不复用普通用户面板的游戏切换与个人导航 */}
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="roles" element={<AdminRolesPage />} />
                <Route path="runs" element={<AdminRunsPage />} />
                <Route path="audit" element={<AdminAuditPage />} />
              </Route>
              <Route element={<AppShell />}>
                <Route index element={<OverviewPage />} />
                <Route path="roles" element={<RolesPage />} />
                <Route path="game-data" element={<GameDataLayout />}>
                  <Route index element={<GameOverviewPage />} />
                  <Route path="characters" element={<GameCharactersPage />} />
                  <Route path="spaceship" element={<SpaceshipPage />} />
                  <Route path="domain" element={<DomainPage />} />
                  <Route path="medals" element={<MedalsPage />} />
                  <Route path="building" element={<BuildingPage />} />
                  <Route path="recruitment" element={<RecruitmentPage />} />
                  <Route path="activities" element={<ActivitiesPage />} />
                </Route>
                <Route path="gacha" element={<GachaPage />} />
                <Route path="runs" element={<RunsPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="data" element={<DataPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="gamedata" element={<Navigate to="/game-data" replace />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </GameProvider>
    </AuthProvider>
  );
}
