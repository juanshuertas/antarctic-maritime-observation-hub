// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Juan Sebastián Huertas Olea. All rights reserved.
// Antarctic Maritime Observation Hub (AMOH)

import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import GoalToast from './components/GoalToast';

// =========================================================================
// ROUTE LAZY LOADING: MINIMAL INITIAL CHUNK, INSTANT LOAD (APPLE STANDARD)
// =========================================================================
const Observatory = lazy(() => import('./pages/Observatory'));
const VerifyPage = lazy(() => import('./pages/VerifyPage'));
const PassportPage = lazy(() => import('./pages/PassportPage'));
const MapPage = lazy(() => import('./pages/MapPage'));
const FieldFly = lazy(() => import('./pages/FieldFly'));
const MobileContribute = lazy(() => import('./pages/MobileContribute'));
const ExpeditionsPage = lazy(() => import('./pages/ExpeditionsPage'));
const BrandPage = lazy(() => import('./pages/BrandPage'));
const ArtPage = lazy(() => import('./pages/ArtPage'));
const AlivePage = lazy(() => import('./pages/AlivePage'));
const ShopPage = lazy(() => import('./pages/ShopPage'));
const CablePage = lazy(() => import('./pages/CablePage'));
const ActionsPage = lazy(() => import('./pages/ActionsPage'));
const ReelStudio = lazy(() => import('./pages/ReelStudio'));
const TitlePage = lazy(() => import('./pages/TitlePage'));
const TendersPage = lazy(() => import('./pages/TendersPage'));
const GivingPage = lazy(() => import('./pages/GivingPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const PhonePage = lazy(() => import('./pages/PhonePage'));
const Core11Page = lazy(() => import('./pages/Core11Page'));
const Credits = lazy(() => import('./pages/Credits'));
const OpportunitiesPage = lazy(() => import('./pages/OpportunitiesPage'));
const DeviceTestPage = lazy(() => import('./pages/DeviceTestPage'));
const OceanForecastPage = lazy(() => import('./pages/OceanForecastPage'));
const CoberturaAisRadarPage = lazy(() => import('./pages/CoberturaAisRadarPage'));

function PageLoader({ label = 'Cargando módulo...' }: { label?: string }) {
  return (
    <div className="min-h-screen bg-[#050d32] flex flex-col items-center justify-center text-[#9ba5bc] font-mono text-xs space-y-3">
      <div className="w-7 h-7 rounded-full border-2 border-[#6fb3f3] border-t-transparent animate-spin" />
      <span className="tracking-widest uppercase text-[10px] text-[#6fb3f3]">{label}</span>
    </div>
  );
}

// =========================================================================
// ROUTE LAZY LOADING: EXPEDITIONS MODULE
// =========================================================================
const ExpeditionsLayout = lazy(() => import('./expeditions/ExpeditionsLayout'));
const ExpeditionsIndex = lazy(() => import('./expeditions/ExpeditionsIndex'));
const ExpeditionOverview = lazy(() => import('./expeditions/ExpeditionOverview'));
const ExpeditionMap = lazy(() => import('./expeditions/ExpeditionMap'));
const ExpeditionSessions = lazy(() => import('./expeditions/ExpeditionSessions'));
const ExpeditionObservations = lazy(() => import('./expeditions/ExpeditionObservations'));
const ExpeditionDevices = lazy(() => import('./expeditions/ExpeditionDevices'));
const ExpeditionScienceHub = lazy(() => import('./expeditions/ExpeditionScienceHub'));
const ExpeditionReview = lazy(() => import('./expeditions/ExpeditionReview'));
const ExpeditionMatchups = lazy(() => import('./expeditions/ExpeditionMatchups'));
const ExpeditionOutputs = lazy(() => import('./expeditions/ExpeditionOutputs'));
const ExpeditionReports = lazy(() => import('./expeditions/ExpeditionReports'));
const ExpeditionData = lazy(() => import('./expeditions/ExpeditionData'));
const ExpeditionSync = lazy(() => import('./expeditions/ExpeditionSync'));
const ExpeditionTeam = lazy(() => import('./expeditions/ExpeditionTeam'));
const ExpeditionSettings = lazy(() => import('./expeditions/ExpeditionSettings'));
const ExpeditionContribute = lazy(() => import('./expeditions/ExpeditionContribute'));

// PAC-Specific Lazy Loaded Workspaces
const ExpeditionReadiness = lazy(() => import('./expeditions/ExpeditionReadiness'));
const ExpeditionDocuments = lazy(() => import('./expeditions/ExpeditionDocuments'));
const ExpeditionTraining = lazy(() => import('./expeditions/ExpeditionTraining'));
const ExpeditionHealth = lazy(() => import('./expeditions/ExpeditionHealth'));
const ExpeditionLogistics = lazy(() => import('./expeditions/ExpeditionLogistics'));
const ExpeditionEquipment = lazy(() => import('./expeditions/ExpeditionEquipment'));
const ExpeditionScience = lazy(() => import('./expeditions/ExpeditionScience'));
const ExpeditionSafety = lazy(() => import('./expeditions/ExpeditionSafety'));
const ExpeditionComms = lazy(() => import('./expeditions/ExpeditionComms'));
const ExpeditionIncidents = lazy(() => import('./expeditions/ExpeditionIncidents'));
const ExpeditionEnvironment = lazy(() => import('./expeditions/ExpeditionEnvironment'));
const ExpeditionReturn = lazy(() => import('./expeditions/ExpeditionReturn'));
const ExpeditionLessons = lazy(() => import('./expeditions/ExpeditionLessons'));

export default function App() {
  const pb124PublicMode = import.meta.env.VITE_PB124_PUBLIC_MODE === '1';
  const routerBase = import.meta.env.BASE_URL === '/'
    ? '/'
    : import.meta.env.BASE_URL.replace(/\/$/, '');

  if (pb124PublicMode) {
    return (
      <BrowserRouter basename={routerBase}>
        <Suspense fallback={<PageLoader label="Cargando PB124 Field Connect..." />}>
          <Routes>
            <Route path="/" element={<Navigate to="/peaceboat/" replace />} />
            <Route path="/peaceboat/*" element={<MobileContribute />} />
            <Route path="/contribute" element={<Navigate to="/peaceboat/" replace />} />
            <Route path="*" element={<Navigate to="/peaceboat/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter basename={routerBase}>
      <Suspense fallback={<PageLoader label="Cargando AMOH..." />}>
        <GoalToast />
        <Routes>
          {/* Map-first: the full AMOH app opens into the observatory. */}
          <Route path="/" element={<Navigate to="/observatory" replace />} />
          <Route path="/observatory" element={<Observatory />} />
          <Route path="/mapas-clasicos" element={<MapPage />} />
          <Route path="/briefing" element={<Navigate to="/observatory" replace />} />
          <Route path="/explore" element={<Navigate to="/observatory" replace />} />
          <Route path="/explore/*" element={<Navigate to="/observatory" replace />} />
          <Route path="/map" element={<Navigate to="/observatory" replace />} />
          <Route path="/sources" element={<Navigate to="/observatory?ver=datos" replace />} />
          <Route path="/data-sources" element={<Navigate to="/observatory?ver=datos" replace />} />
          <Route path="/science" element={<Navigate to="/observatory" replace />} />
          <Route path="/science/*" element={<Navigate to="/observatory" replace />} />
          <Route path="/reports" element={<Navigate to="/observatory?ver=reportes" replace />} />
          <Route path="/reports/*" element={<Navigate to="/observatory?ver=reportes" replace />} />
          <Route path="/opportunities" element={<OpportunitiesPage />} />
          <Route path="/context" element={<Navigate to="/observatory" replace />} />
          <Route path="/stories" element={<Navigate to="/observatory" replace />} />
          <Route path="/cameras" element={<Navigate to="/observatory?ver=camaras" replace />} />
          <Route path="/pronostico" element={<OceanForecastPage />} />
          <Route path="/forecast" element={<Navigate to="/pronostico" replace />} />
          <Route path="/cobertura-ais-radar" element={<CoberturaAisRadarPage />} />
          <Route path="/atlas" element={<Navigate to="/observatory" replace />} />
          <Route path="/field/atlas" element={<Navigate to="/observatory" replace />} />
          <Route path="/scenarios" element={<Navigate to="/observatory" replace />} />
          <Route path="/lab" element={<Navigate to="/observatory" replace />} />
          <Route path="/intelligence" element={<Navigate to="/observatory" replace />} />
          <Route path="/observations" element={<Navigate to="/observatory" replace />} />
          <Route path="/review" element={<Navigate to="/observatory" replace />} />
          <Route path="/governance" element={<Navigate to="/observatory" replace />} />
          <Route path="/overview" element={<Navigate to="/observatory" replace />} />
          {/* Standalone — no AppShell chrome, this is what the QR code opens on a phone. */}
          <Route path="/fieldfly" element={<FieldFly />} />
          <Route path="/contribute" element={<MobileContribute />} />
          <Route path="/field/device-test" element={<DeviceTestPage />} />
          <Route path="/device-test" element={<Navigate to="/field/device-test" replace />} />
          <Route path="/field-logger" element={<Navigate to="/observatory?ver=observar" replace />} />
          <Route path="/bitacora" element={<Navigate to="/observatory?ver=observar" replace />} />
          <Route path="/onboard" element={<Navigate to="/observatory?ver=observar" replace />} />
          <Route path="/bordo" element={<Navigate to="/observatory?ver=observar" replace />} />
          <Route path="/app" element={<Navigate to="/observatory?ver=observar" replace />} />
          <Route path="/science-hub" element={<Navigate to="/observatory" replace />} />
          <Route path="/science-hub-wall" element={<Navigate to="/observatory" replace />} />
          <Route path="/kiosk" element={<Navigate to="/observatory" replace />} />

          {/* Pasaporte científico de campo: una sola página. */}
          <Route path="/passport" element={<PassportPage />} />
          <Route path="/marca" element={<BrandPage />} />
          <Route path="/tienda" element={<ShopPage />} />
          <Route path="/cable" element={<CablePage />} />
          <Route path="/acciones" element={<ActionsPage />} />
          <Route path="/reels" element={<ReelStudio />} />
          <Route path="/titulo" element={<TitlePage />} />
          <Route path="/licitaciones" element={<TendersPage />} />
          <Route path="/aportes" element={<GivingPage />} />
          <Route path="/laminas" element={<ArtPage />} />
          <Route path="/viva" element={<AlivePage />} />
          <Route path="/logros" element={<GoalsPage />} />
          <Route path="/revistas" element={<LibraryPage />} />
          <Route path="/telefono" element={<PhonePage />} />
          <Route path="/core11" element={<Core11Page />} />
          <Route path="/rov" element={<Navigate to="/core11" replace />} />
          <Route path="/sala" element={<Navigate to="/observatory?ver=sala" replace />} />
          <Route path="/verificar" element={<VerifyPage />} />
          <Route path="/passport/*" element={<Navigate to="/passport" replace />} />

          {/* AMOH Expeditions — Master Engine (Lazy Loaded) */}
          <Route path="/expeditions" element={<ExpeditionsPage />} />
          <Route
            path="/expeditions/prototipo"
            element={
              <Suspense fallback={<PageLoader label="Cargando Expediciones AMOH..." />}>
                <ExpeditionsIndex />
              </Suspense>
            }
          />
          <Route
            path="/expeditions/pac"
            element={<Navigate to="/expeditions/exp-pac-13/overview" replace />}
          />
          <Route
            path="/expeditions/contribute"
            element={
              <Suspense fallback={<PageLoader label="Cargando Expediciones AMOH..." />}>
                <ExpeditionContribute />
              </Suspense>
            }
          />
          <Route
            path="/expeditions/:expeditionId"
            element={
              <Suspense fallback={<PageLoader label="Cargando Expediciones AMOH..." />}>
                <ExpeditionsLayout />
              </Suspense>
            }
          >
            <Route index element={<ExpeditionOverview />} />
            <Route path="overview" element={<ExpeditionOverview />} />
            <Route path="map" element={<ExpeditionMap />} />
            <Route path="sessions" element={<ExpeditionSessions />} />
            <Route path="observations" element={<ExpeditionObservations />} />
            <Route path="devices" element={<ExpeditionDevices />} />
            <Route path="science-hub" element={<ExpeditionScienceHub />} />
            <Route path="review" element={<ExpeditionReview />} />
            <Route path="matchups" element={<ExpeditionMatchups />} />
            <Route path="outputs" element={<ExpeditionOutputs />} />
            <Route path="reports" element={<ExpeditionReports />} />
            <Route path="data" element={<ExpeditionData />} />
            <Route path="sync" element={<ExpeditionSync />} />
            <Route path="team" element={<ExpeditionTeam />} />
            <Route path="settings" element={<ExpeditionSettings />} />

            {/* PAC Specific Sub-routes */}
            <Route path="readiness" element={<ExpeditionReadiness />} />
            <Route path="checklist" element={<ExpeditionReadiness />} />
            <Route path="documents" element={<ExpeditionDocuments />} />
            <Route path="training" element={<ExpeditionTraining />} />
            <Route path="health" element={<ExpeditionHealth />} />
            <Route path="logistics" element={<ExpeditionLogistics />} />
            <Route path="equipment" element={<ExpeditionEquipment />} />
            <Route path="science" element={<ExpeditionScience />} />
            <Route path="safety" element={<ExpeditionSafety />} />
            <Route path="comms" element={<ExpeditionComms />} />
            <Route path="incidents" element={<ExpeditionIncidents />} />
            <Route path="environment" element={<ExpeditionEnvironment />} />
            <Route path="return" element={<ExpeditionReturn />} />
            <Route path="lessons" element={<ExpeditionLessons />} />
          </Route>

          <Route path="/design-system" element={<Navigate to="/observatory" replace />} />
          <Route path="/credits" element={<Credits />} />
          <Route path="*" element={<Navigate to="/observatory" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
