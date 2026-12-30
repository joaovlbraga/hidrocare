/**
 * Copyright (c) 2026 João Vitor de Pellegrini Lima Braga. All rights reserved.
 * This software is the confidential and proprietary information of João Vitor de Lima Pellegrini Braga.
 * System: HidroCare
 */

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bed,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Droplets,
  Minus,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert } from "@/components/ui/alert";
import { AppShell } from "@/components/app-shell";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

type Patient = {
  id: number;
  full_name: string;
  uti?: string;
  bed: string;
  medical_record: string;
  is_admitted: boolean;
  is_buffer?: boolean;
};

type DailyBalance = {
  patient_id: number;
  date: string;
  input_ml: number;
  output_ml: number;
  balance_ml: number;
  status: string;
  qualitative_records: FluidRecord[];
};

type FluidRecord = {
  id: number;
  category: string;
  volume_ml: number | string | null;
  qualitative_value: string | null;
  notes: string | null;
  occurred_at: string;
};

type PatientBalance = Patient & { balance: DailyBalance | null; qualitativeRecords?: FluidRecord[] };

type BufferStatus = {
  uti: string;
  is_occupied: boolean;
  buffer_occupied_at: string | null;
  buffer_parked_patient_id: number | null;
};

const categoryLabels: Record<string, string> = {
  ORAL_DIET: "Dieta Oral",
  ENTERAL_DIET: "SNE",
  PARENTERAL_NUTRITION: "NPT",
  FILTERED_WATER: "H₂O",
  IV_HYDRATION: "Hidratação IV",
  MEDICATION: "Medicação",
  TRANSFUSION: "Transfusão",
  OTHER_INPUT: "Outro (Ganho)",
  URINE: "Diurese",
  STOOL: "Fezes",
  VOMIT: "Vômito",
  DRAIN: "Dreno",
  BLEEDING: "Sangramento",
  OTHER_OUTPUT: "Outro (Perda)",
  SNE_SNG: "SNE/SNG",
};

function formatCategory(category: string) {
  return categoryLabels[category] || category;
}

const WARNING_THRESHOLD_ML = 500;
const CRITICAL_THRESHOLD_ML = 1500;

function severityOf(balanceMl: number): "stable" | "warning" | "critical" {
  const abs = Math.abs(balanceMl);
  if (abs >= CRITICAL_THRESHOLD_ML) return "critical";
  if (abs >= WARNING_THRESHOLD_ML) return "warning";
  return "stable";
}

const severityLabel: Record<"stable" | "warning" | "critical", string> = {
  stable: "Estável",
  warning: "Atenção",
  critical: "Crítico",
};

function SeverityIcon({ variant }: { variant: "stable" | "warning" | "critical" }) {
  if (variant === "critical") return <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (variant === "warning") return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

function formatMlNumber(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("pt-BR")}`;
}

function formatMl(value: number) {
  return `${formatMlNumber(value)} mL`;
}

/**
 * Returns the active clinical shift date (YYYY-MM-DD) in the browser's local timezone.
 * Clinical shifts run 07:00 -> 07:00, so between 00:00 and 06:59 local time the active
 * shift is still yesterday's date. Uses local date parts instead of UTC toISOString()
 * so late-evening hours (21:00-23:59 BRT) never jump ahead to tomorrow's empty shift.
 */
function getActiveShiftDateIso(): string {
  const now = new Date();
  if (now.getHours() < 7) {
    now.setDate(now.getDate() - 1);
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCurrentShiftLabel() {
  const hour = new Date().getHours();
  return hour >= 7 && hour < 19 ? "Plantão Diurno" : "Plantão Noturno";
}

function naturalSortBed(aBed: string, bBed: string): number {
  return aBed.localeCompare(bBed, undefined, { numeric: true, sensitivity: "base" });
}

const BUFFER_DWELL_WARN_MINUTES = 30;

function formatDwellMinutes(occupiedAt: string | null): string | null {
  if (!occupiedAt) return null;
  const now = new Date();
  const start = new Date(occupiedAt);
  const diffMs = now.getTime() - start.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 60) return `${diffMinutes} min`;
  const hours = Math.floor(diffMinutes / 60);
  const minutes = diffMinutes % 60;
  return `${hours}h ${minutes}min`;
}

function isDwellWarning(occupiedAt: string | null): boolean {
  if (!occupiedAt) return false;
  const now = new Date();
  const start = new Date(occupiedAt);
  const diffMinutes = (now.getTime() - start.getTime()) / 60000;
  return diffMinutes > BUFFER_DWELL_WARN_MINUTES;
}

// ---------------------------------------------------------------------------
// Custom Clinical Chart Tooltip
// ---------------------------------------------------------------------------
interface ChartTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: { label: string; bed: string; patientName: string; entradas: number; saidas: number; saldo: number };
}

function ClinicalChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const row = payload[0].payload;
  const saldoTone =
    row.saldo > 0 ? "text-hospital-700" : row.saldo < 0 ? "text-amber-700" : "text-slate-700";

  return (
    <div className="min-w-[200px] rounded-xl border border-slate-200/90 bg-white/98 p-3 shadow-card-hover backdrop-blur-sm text-xs">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 mb-2">
        <span className="font-mono font-semibold text-hospital-900">LEITO {row.bed}</span>
        <span className="truncate max-w-[130px] text-[11px] font-medium text-slate-500">
          {row.patientName}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#0F4C81]" aria-hidden="true" />
            Entradas
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {row.entradas.toLocaleString("pt-BR")} mL
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#D97706]" aria-hidden="true" />
            Saídas
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {row.saidas.toLocaleString("pt-BR")} mL
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 mt-1.5">
          <span className="font-medium text-slate-700">Saldo (24h)</span>
          <span className={`font-mono font-bold tabular-nums ${saldoTone}`}>
            {formatMl(row.saldo)}
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OccupyModal — moves an admitted patient from the selected UTI into the buffer
// ---------------------------------------------------------------------------
interface OccupyModalProps {
  open: boolean;
  uti: string;
  /** Admitted, non-buffer patients in the chosen UTI */
  eligiblePatients: Patient[];
  onClose: () => void;
  onSuccess: () => void;
}

function OccupyModal({ open, uti, eligiblePatients, onClose, onSuccess }: OccupyModalProps) {
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (open) {
      setSelectedPatientId("");
      setErrorMsg("");
      setSubmitting(false);
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/buffer/${encodeURIComponent(uti)}/occupy`, {
        method: "PATCH",
        body: JSON.stringify({ patient_id: Number(selectedPatientId) }),
      });
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Não foi possível ocupar o leito de remanejamento.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="rounded-xl border-slate-200/90">
        <DialogHeader>
          <DialogTitle>Ocupar Leito de Remanejamento</DialogTitle>
          <DialogDescription>
            Selecione o paciente da <strong>{uti}</strong> que será movido para o leito de remanejamento.
          </DialogDescription>
        </DialogHeader>

        <form id="occupy-form" onSubmit={handleSubmit} className="space-y-4 py-2">
          <div>
            <Label htmlFor="occupy-patient-select">Paciente</Label>
            {eligiblePatients.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500 italic">
                Nenhum paciente admitido disponível na {uti}.
              </p>
            ) : (
              <Select
                value={selectedPatientId}
                onValueChange={setSelectedPatientId}
              >
                <SelectTrigger id="occupy-patient-select" aria-label="Selecionar paciente">
                  <SelectValue placeholder="Selecione um paciente…" />
                </SelectTrigger>
                <SelectContent>
                  {eligiblePatients.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.full_name} — Leito {p.bed}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {errorMsg && (
            <Alert variant="error" role="alert">
              {errorMsg}
            </Alert>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="occupy-form"
            size="sm"
            loading={submitting}
            disabled={!selectedPatientId || eligiblePatients.length === 0}
          >
            Confirmar Ocupação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// ReleaseModal — releases the buffer and assigns the patient to a new bed
// ---------------------------------------------------------------------------
interface ReleaseModalProps {
  open: boolean;
  uti: string;
  onClose: () => void;
  onSuccess: () => void;
}

function ReleaseModal({ open, uti, onClose, onSuccess }: ReleaseModalProps) {
  const [destinationBed, setDestinationBed] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDestinationBed("");
      setErrorMsg("");
      setSubmitting(false);
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const bed = destinationBed.trim();
    if (!bed) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/buffer/${encodeURIComponent(uti)}/release`, {
        method: "PATCH",
        body: JSON.stringify({ destination_bed: bed }),
      });
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Não foi possível liberar o leito de remanejamento.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="rounded-xl border-slate-200/90">
        <DialogHeader>
          <DialogTitle>Liberar Leito de Remanejamento</DialogTitle>
          <DialogDescription>
            Informe o leito de destino para o paciente atualmente em remanejamento na <strong>{uti}</strong>.
          </DialogDescription>
        </DialogHeader>

        <form id="release-form" onSubmit={handleSubmit} className="space-y-4 py-2">
          <div>
            <Label htmlFor="release-destination-bed">Leito de destino</Label>
            <Input
              ref={inputRef}
              id="release-destination-bed"
              type="text"
              placeholder="Ex: 03"
              value={destinationBed}
              onChange={(e) => setDestinationBed(e.target.value)}
              autoComplete="off"
              aria-invalid={errorMsg ? true : undefined}
              required
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Digite o número/identificador do leito de destino (ex: 03, 4A).
            </p>
          </div>

          {errorMsg && (
            <Alert variant="error" role="alert">
              {errorMsg}
            </Alert>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="release-form"
            size="sm"
            loading={submitting}
            disabled={!destinationBed.trim()}
          >
            Confirmar Liberação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// DashboardPage — ICU Panoramic Command View
// ---------------------------------------------------------------------------
export default function DashboardPage() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [patients, setPatients] = useState<PatientBalance[] | null>(null);
  const [bufferStatus, setBufferStatus] = useState<BufferStatus[] | null>(null);
  const [error, setError] = useState("");
  const [activeUtiTab, setActiveUtiTab] = useState<"UTI 1" | "UTI 2">("UTI 1");

  // Modal state
  const [isOccupyModalOpen, setIsOccupyModalOpen] = useState(false);
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [selectedModalUti, setSelectedModalUti] = useState<string>("");

  useEffect(() => {
    const token = sessionStorage.getItem("access_token");
    if (!token) {
      router.replace("/login");
      return;
    }
    setIsAuthenticated(true);
  }, [router]);

  const loadDashboard = useCallback(async () => {
    setError("");
    try {
      const [list, buffers] = await Promise.all([
        apiFetch("/patients"),
        apiFetch("/patients/buffer"),
      ]);
      const shiftDate = getActiveShiftDateIso();
      const withBalances = await Promise.all(
        list.map(async (patient: Patient) => {
          try {
            const balance: DailyBalance = await apiFetch(
              `/balances/patients/${patient.id}/daily?target_date=${shiftDate}`
            );
            const qualitativeRecords: FluidRecord[] = balance.qualitative_records || [];
            return { ...patient, balance, qualitativeRecords };
          } catch {
            return { ...patient, balance: null, qualitativeRecords: [] };
          }
        })
      );
      setPatients(withBalances);
      setBufferStatus(buffers);
    } catch (err) {
      setPatients([]);
      setBufferStatus([]);
      setError(err instanceof Error ? err.message : "Não foi possível carregar os dados do dashboard.");
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    loadDashboard();
  }, [isAuthenticated, loadDashboard]);

  function handleModalSuccess() {
    setIsOccupyModalOpen(false);
    setIsReleaseModalOpen(false);
    setSelectedModalUti("");
    loadDashboard();
  }

  const loading = patients === null;

  const filteredPatients = useMemo(() => {
    if (!patients) return [];
    return patients
      .filter((p) => !p.is_buffer && (p.uti || "UTI 1") === activeUtiTab)
      .sort((a, b) => naturalSortBed(a.bed, b.bed));
  }, [patients, activeUtiTab]);

  const eligiblePatientsForOccupy = useMemo(() => {
    if (!patients || !selectedModalUti) return [];
    return patients.filter(
      (p) => !p.is_buffer && p.is_admitted && (p.uti || "UTI 1") === selectedModalUti
    );
  }, [patients, selectedModalUti]);

  const withBalance = (patients ?? []).filter(
    (p): p is PatientBalance & { balance: DailyBalance } => p.balance !== null
  );
  const alertsCount = withBalance.filter((p) => severityOf(p.balance.balance_ml) !== "stable").length;
  const averageBalance = withBalance.length
    ? Math.round(withBalance.reduce((sum, p) => sum + p.balance.balance_ml, 0) / withBalance.length)
    : 0;

  const chartData = filteredPatients
    .filter((p): p is PatientBalance & { balance: DailyBalance } => p.balance !== null)
    .map((p) => {
      const entradas = Math.max(0, Number(p.balance.input_ml) || 0);
      const saidas = Math.abs(Number(p.balance.output_ml) || 0);
      const saldo = Number(p.balance.balance_ml) || 0;
      return {
        label: `L.${p.bed}`,
        bed: p.bed,
        patientName: p.full_name,
        entradas,
        saidas,
        saldo,
      };
    });

  const allChartZero =
    chartData.length > 0 && chartData.every((row) => row.entradas === 0 && row.saidas === 0);

  if (isAuthenticated === null || !isAuthenticated) {
    return null;
  }

  const formattedDate = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Tactile Unit Switcher */}
        <header className="flex flex-col gap-4 border-b border-slate-200/85 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/90 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <Calendar className="h-3.5 w-3.5 text-hospital-700" aria-hidden="true" />
                <span className="tabular-nums">{formattedDate}</span>
                <span className="text-slate-300" aria-hidden="true">•</span>
                <span className="text-slate-600">{getCurrentShiftLabel()}</span>
              </span>
            </div>
            <div>
              <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-950">
                Visão geral do plantão UTI
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Monitoramento panorâmico de leitos e balanço hídrico acumulado em 24 horas
              </p>
            </div>
          </div>

          {/* Tactile Segmented Control */}
          <div
            role="tablist"
            aria-label="Selecionar unidade UTI"
            className="inline-flex items-center self-start sm:self-auto rounded-xl bg-slate-200/75 p-1 border border-slate-200/90 text-xs"
          >
            {(["UTI 1", "UTI 2"] as const).map((uti) => {
              const count = (patients ?? []).filter(
                (p) => !p.is_buffer && (p.uti || "UTI 1") === uti
              ).length;
              const isActive = activeUtiTab === uti;
              return (
                <button
                  key={uti}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveUtiTab(uti)}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 transition-all duration-150 ${
                    isActive
                      ? "bg-white text-hospital-900 shadow-sm ring-1 ring-slate-200/80 font-semibold"
                      : "text-slate-600 hover:text-slate-900 font-medium"
                  }`}
                >
                  <Building2
                    className={`h-3.5 w-3.5 ${isActive ? "text-hospital-700" : "text-slate-400"}`}
                    aria-hidden="true"
                  />
                  <span>{uti}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? "bg-hospital-50 text-hospital-800 ring-1 ring-inset ring-hospital-200/80"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </header>

        {error && <Alert variant="error">{error}</Alert>}

        {/* KPI Command Strip */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-[116px] w-full rounded-xl" />
            <Skeleton className="h-[116px] w-full rounded-xl" />
            <Skeleton className="h-[116px] w-full rounded-xl" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* KPI 1: Leitos Ativos */}
            <Card className="relative overflow-hidden border-slate-200/85 bg-white shadow-card">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-hospital-700" aria-hidden="true" />
              <CardContent className="p-5 pt-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                      Leitos Ativos · {activeUtiTab}
                    </p>
                    <div className="flex items-baseline gap-1.5">
                      <p className="font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
                        {filteredPatients.length}
                      </p>
                      <span className="text-xs font-medium text-slate-500">
                        {filteredPatients.length === 1 ? "leito" : "leitos"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 pt-0.5">
                      {filteredPatients.length === 0
                        ? "Nenhum internado nesta unidade"
                        : "Pacientes em monitoramento contínuo"}
                    </p>
                  </div>
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-hospital-50 text-hospital-700 ring-1 ring-inset ring-hospital-200/70">
                    <Users className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* KPI 2: Saldo Médio Global */}
            <Card className="relative overflow-hidden border-slate-200/85 bg-white shadow-card">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-sky-600" aria-hidden="true" />
              <CardContent className="p-5 pt-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                      Saldo Médio Global
                    </p>
                    <div className="flex items-baseline gap-1.5">
                      <p className="font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
                        {withBalance.length ? formatMlNumber(averageBalance) : "—"}
                      </p>
                      {withBalance.length > 0 && (
                        <span className="text-xs font-medium text-slate-500">mL</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 pt-0.5">
                      {withBalance.length
                        ? `Média de ${withBalance.length} ${withBalance.length === 1 ? "paciente" : "pacientes"} hoje`
                        : "Sem lançamentos registrados hoje"}
                    </p>
                  </div>
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200/70">
                    <TrendingUp className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* KPI 3: Alertas Clínicos */}
            <Card
              className={`relative overflow-hidden shadow-card ${
                alertsCount > 0
                  ? "bg-rose-50/35 border-rose-200/90"
                  : "bg-white border-slate-200/85"
              }`}
            >
              <div
                className={`absolute inset-x-0 top-0 h-[3px] ${
                  alertsCount > 0 ? "bg-rose-600" : "bg-emerald-600"
                }`}
                aria-hidden="true"
              />
              <CardContent className="p-5 pt-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                      Alertas Clínicos
                    </p>
                    <div className="flex items-baseline gap-1.5">
                      <p
                        className={`font-mono text-3xl font-bold tracking-tight tabular-nums ${
                          alertsCount > 0 ? "text-status-critical-fg" : "text-slate-950"
                        }`}
                      >
                        {alertsCount}
                      </p>
                      <span
                        className={`text-xs font-medium ${
                          alertsCount > 0 ? "text-status-critical-fg/80" : "text-slate-500"
                        }`}
                      >
                        {alertsCount === 1 ? "alerta" : "alertas"}
                      </span>
                    </div>
                    <p
                      className={`text-xs pt-0.5 ${
                        alertsCount > 0 ? "text-status-critical-fg font-medium" : "text-slate-500"
                      }`}
                    >
                      {alertsCount > 0
                        ? "Requerem atenção assistencial"
                        : "Todos os pacientes em faixa estável"}
                    </p>
                  </div>
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset ${
                      alertsCount > 0
                        ? "bg-status-critical-bg text-status-critical-fg ring-status-critical-border"
                        : "bg-status-stable-bg text-status-stable-fg ring-status-stable-border"
                    }`}
                  >
                    {alertsCount > 0 ? (
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Leitos de Remanejamento — Slim Operational Utility Strip */}
        <Card className="border-slate-200/85 bg-white shadow-card">
          <div className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-slate-600">
                Leitos de Remanejamento
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200/90 tabular-nums">
                <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                Limite de alerta: {BUFFER_DWELL_WARN_MINUTES} min
              </span>
            </div>

            {bufferStatus === null ? (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                <Skeleton className="h-11 w-full rounded-lg" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {bufferStatus.map((buf) => {
                  const dwell = formatDwellMinutes(buf.buffer_occupied_at);
                  const warn = isDwellWarning(buf.buffer_occupied_at);
                  const isOccupied = buf.is_occupied;
                  const parkedPatient = buf.buffer_parked_patient_id
                    ? (patients ?? []).find((p) => p.id === buf.buffer_parked_patient_id)
                    : null;

                  if (!isOccupied) {
                    return (
                      <div
                        key={buf.uti}
                        className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300/90 bg-canvas/55 px-3 py-2 transition-colors hover:bg-canvas"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white border border-slate-200/90 text-slate-500">
                            <Bed className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {buf.uti}
                          </span>
                          <Badge variant="neutral" className="text-[11px] py-0.5 px-2 whitespace-nowrap">
                            <CheckCircle2 className="h-3 w-3 text-slate-500" aria-hidden="true" />
                            Disponível
                          </Badge>
                        </div>

                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 shrink-0 bg-white text-xs font-semibold hover:bg-hospital-50 hover:text-hospital-800 hover:border-hospital-300"
                          onClick={() => {
                            setSelectedModalUti(buf.uti);
                            setIsOccupyModalOpen(true);
                          }}
                        >
                          Ocupar Leito
                        </Button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={buf.uti}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors ${
                        warn
                          ? "bg-status-critical-bg/75 border-status-critical-border"
                          : "bg-status-warning-bg/80 border-status-warning-border"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ring-1 ring-inset ${
                            warn
                              ? "bg-rose-100 text-status-critical-fg ring-rose-200"
                              : "bg-amber-100 text-status-warning-fg ring-amber-200"
                          }`}
                        >
                          <Bed className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-semibold text-slate-950 whitespace-nowrap">
                          {buf.uti}
                        </span>
                        <Badge variant={warn ? "critical" : "warning"} className="text-[11px] py-0.5 px-2 whitespace-nowrap shrink-0">
                          {warn ? (
                            <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          {warn ? `>${BUFFER_DWELL_WARN_MINUTES}m` : "Em uso"}
                        </Badge>
                        <span className="text-xs font-medium text-slate-800 truncate">
                          {parkedPatient ? parkedPatient.full_name : `ID ${buf.buffer_parked_patient_id}`}
                        </span>
                        {dwell && (
                          <span
                            className={`hidden sm:inline-flex items-center gap-1 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                              warn ? "text-status-critical-fg font-semibold" : "text-status-warning-fg font-medium"
                            }`}
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {dwell}
                          </span>
                        )}
                      </div>

                      <Button
                        size="sm"
                        variant={warn ? "destructive" : "outline"}
                        className={`h-7 px-2.5 shrink-0 text-xs font-semibold ${
                          !warn ? "bg-white border-amber-300 text-amber-950 hover:bg-amber-100/80" : ""
                        }`}
                        onClick={() => {
                          setSelectedModalUti(buf.uti);
                          setIsReleaseModalOpen(true);
                        }}
                      >
                        Liberar
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Full-Width Stacked Analytics & Clinical Table */}
        <div className="space-y-6">
          {/* Card A: Full-Width Clinical Comparison Chart */}
          <Card className="border-slate-200/85 bg-white shadow-card">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-[15px] font-semibold text-slate-950">
                    Entradas vs. Saídas por Leito ({activeUtiTab})
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Volume acumulado em 24h ordenado sequencialmente por leito
                  </CardDescription>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-canvas px-2 py-1 font-mono text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200/80">
                  <Droplets className="h-3 w-3 text-hospital-700" aria-hidden="true" />
                  mL / 24h
                </span>
              </div>
            </CardHeader>
            <CardContent className="pt-2 pb-4">
              {loading ? (
                <Skeleton className="h-[250px] w-full rounded-xl" />
              ) : chartData.length === 0 ? (
                <div className="grid h-[250px] place-items-center rounded-xl border border-dashed border-slate-200 bg-canvas/60 text-sm text-slate-500">
                  Nenhum registro hídrico lançado para {activeUtiTab} hoje.
                </div>
              ) : (
                <div
                  className="relative h-[250px]"
                  role="img"
                  aria-label={`Gráfico de barras comparando entradas e saídas por leito na ${activeUtiTab}`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      key={activeUtiTab}
                      data={chartData}
                      barGap={5}
                      margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <ReferenceLine y={0} stroke="#cbd5e1" strokeWidth={1} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#475569", fontSize: 12, fontWeight: 500 }}
                      />
                      <YAxis
                        unit=" mL"
                        domain={allChartZero ? [0, 1000] : [0, "auto"]}
                        ticks={allChartZero ? [0, 250, 500, 750, 1000] : undefined}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#64748b", fontSize: 11 }}
                        width={76}
                      />
                      <Tooltip
                        cursor={{ fill: "rgba(15, 76, 129, 0.05)" }}
                        content={<ClinicalChartTooltip />}
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        wrapperStyle={{ fontSize: 12, paddingTop: 10, color: "#475569" }}
                        formatter={(value) => (value === "entradas" ? "Entradas (mL)" : "Saídas (mL)")}
                      />
                      <Bar dataKey="entradas" fill="#0F4C81" radius={[5, 5, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="saidas" fill="#D97706" radius={[5, 5, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                  {allChartZero && (
                    <div
                      role="status"
                      className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center px-4"
                    >
                      <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200/90 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm backdrop-blur-sm">
                        <Droplets className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span>Nenhum lançamento de fluidos registrado nesta unidade na janela de 24h</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card B: Full-Width Symmetric Clinical Table */}
          <Card className="border-slate-200/85 bg-white shadow-card overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <CardTitle className="text-[15px] font-semibold text-slate-950">
                        Pacientes na {activeUtiTab}
                      </CardTitle>
                      <Badge variant="info" className="font-mono tabular-nums whitespace-nowrap">
                        {filteredPatients.length}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Selecione um paciente para abrir a planilha de balanço hídrico
                    </CardDescription>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-5 space-y-2.5">
                  <Skeleton className="h-11 w-full rounded-lg" />
                  <Skeleton className="h-11 w-full rounded-lg" />
                  <Skeleton className="h-11 w-full rounded-lg" />
                </div>
              ) : filteredPatients.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Nenhum paciente cadastrado na {activeUtiTab}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-canvas/80 border-b border-slate-200/85 text-[11px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                      <tr>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[110px] whitespace-nowrap">
                          Leito
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold">
                          Paciente
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[130px] whitespace-nowrap">
                          Prontuário
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[150px] whitespace-nowrap">
                          Status Clínico
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[140px] text-right whitespace-nowrap">
                          Saldo (24h)
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[48px] text-right whitespace-nowrap">
                          <span className="sr-only">Ação</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPatients.map((patient) => {
                        const severity = patient.balance ? severityOf(patient.balance.balance_ml) : null;
                        const balanceMl = patient.balance?.balance_ml ?? 0;
                        const balanceTone =
                          balanceMl > 0
                            ? "text-hospital-800 bg-hospital-50/80 ring-hospital-200/70"
                            : balanceMl < 0
                              ? "text-status-warning-fg bg-status-warning-bg/80 ring-status-warning-border"
                              : "text-slate-700 bg-slate-100/80 ring-slate-200/80";

                        return (
                          <tr
                            key={patient.id}
                            onClick={() => router.push("/registros")}
                            className="group cursor-pointer transition-colors hover:bg-canvas/75"
                          >
                            <td className="py-2.5 px-4 align-middle whitespace-nowrap w-[110px]">
                              <span className="inline-flex items-center rounded-md bg-hospital-50 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-hospital-800 ring-1 ring-inset ring-hospital-200/80 tabular-nums">
                                LEITO {patient.bed}
                              </span>
                            </td>

                            <td className="py-2.5 px-4 align-middle min-w-[200px]">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate group-hover:text-hospital-900 transition-colors">
                                  {patient.full_name}
                                </p>
                                {patient.qualitativeRecords && patient.qualitativeRecords.length > 0 && (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {patient.qualitativeRecords.map((r) => (
                                      <span
                                        key={r.id}
                                        title={r.notes || ""}
                                        className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200/70"
                                      >
                                        {formatCategory(r.category)}: {r.qualitative_value}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="py-2.5 px-4 align-middle w-[130px] whitespace-nowrap font-mono text-xs text-slate-600 tabular-nums">
                              {patient.medical_record}
                            </td>

                            <td className="py-2.5 px-4 align-middle w-[150px] whitespace-nowrap">
                              {severity ? (
                                <Badge variant={severity} className="text-[11px] py-0.5 px-2 whitespace-nowrap">
                                  <SeverityIcon variant={severity} />
                                  {severityLabel[severity]}
                                </Badge>
                              ) : (
                                <Badge variant="neutral" className="text-[11px] py-0.5 px-2 whitespace-nowrap">
                                  Sem registro
                                </Badge>
                              )}
                            </td>

                            <td className="py-2.5 px-4 align-middle w-[140px] text-right whitespace-nowrap">
                              {patient.balance ? (
                                <span
                                  className={`inline-flex items-center justify-end gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ring-1 ring-inset ${balanceTone}`}
                                >
                                  {balanceMl > 0 ? (
                                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  ) : balanceMl < 0 ? (
                                    <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  )}
                                  {formatMl(patient.balance.balance_ml)}
                                </span>
                              ) : (
                                <span className="font-mono text-xs text-slate-400">—</span>
                              )}
                            </td>

                            <td className="py-2.5 px-4 align-middle w-[48px] text-right whitespace-nowrap">
                              <Link
                                href="/registros"
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Abrir registros de ${patient.full_name}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-all group-hover:bg-hospital-50 group-hover:text-hospital-700 group-hover:translate-x-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hospital-600"
                              >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Buffer Modals */}
      <OccupyModal
        open={isOccupyModalOpen}
        uti={selectedModalUti}
        eligiblePatients={eligiblePatientsForOccupy}
        onClose={() => {
          setIsOccupyModalOpen(false);
          setSelectedModalUti("");
        }}
        onSuccess={handleModalSuccess}
      />
      <ReleaseModal
        open={isReleaseModalOpen}
        uti={selectedModalUti}
        onClose={() => {
          setIsReleaseModalOpen(false);
          setSelectedModalUti("");
        }}
        onSuccess={handleModalSuccess}
      />
    </AppShell>
  );
}
