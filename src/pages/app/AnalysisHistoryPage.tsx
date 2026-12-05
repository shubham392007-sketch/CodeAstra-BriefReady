import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { AnalysisHistoryTable } from "@/components/app/phase2/AnalysisHistoryTable";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  ALL_PROJECTS,
  ANALYSIS_HISTORY_RECORDS,
  BAKERY_PROJECT,
  type ProjectStatusLabel,
} from "@/data/mockProjects";

type DateRangeFilter = "all" | "today" | "7days" | "30days";
type StatusFilter = "all" | ProjectStatusLabel;
type SortOrder = "newest" | "oldest";

export const AnalysisHistoryPage: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState<DateRangeFilter>("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [showSkeleton, setShowSkeleton] = useState(false);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ANALYSIS_HISTORY_RECORDS.filter((rec) => {
      const matchesSearch =
        !q ||
        rec.projectName.toLowerCase().includes(q) ||
        rec.sourceLabel.toLowerCase().includes(q) ||
        rec.sourceId.toLowerCase().includes(q);
      const matchesDate =
        dateRange === "all" ||
        (dateRange === "today" && rec.dateBucket === "today") ||
        (dateRange === "7days" &&
          (rec.dateBucket === "today" || rec.dateBucket === "7days")) ||
        dateRange === "30days";
      const matchesProject =
        projectFilter === "all" || rec.projectId === projectFilter;
      const matchesStatus =
        statusFilter === "all" || rec.status === statusFilter;
      return matchesSearch && matchesDate && matchesProject && matchesStatus;
    });

    return [...list].sort((a, b) =>
      sortOrder === "newest"
        ? b.dateSortValue - a.dateSortValue
        : a.dateSortValue - b.dateSortValue
    );
  }, [searchQuery, dateRange, projectFilter, statusFilter, sortOrder]);

  const handlePreviewLoading = () => {
    setShowSkeleton(true);
    window.setTimeout(() => setShowSkeleton(false), 750);
  };

  return (
    <AppShell
      activeSection="history"
      project={BAKERY_PROJECT}
      pageTitle="ANALYSIS HISTORY"
      pageDescription="Revisit previous analyses and continue working on your projects."
      breadcrumbLabel="Analysis History"
      primaryAction={
        <button
          type="button"
          onClick={handlePreviewLoading}
          className="br-btn br-btn-ghost px-4 py-2.5"
        >
          Preview Loading State
        </button>
      }
    >
      {/* Prototype Disclosure */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream-2 px-4 py-3 shadow-sticker">
        <div className="flex flex-wrap items-center gap-2">
          <SampleDataBadge />
          <p className="font-ui text-xs font-semibold text-ink/85">
            Illustrative analysis runs using local mock data. History is not persisted to a database.
          </p>
        </div>
        <span className="font-mono text-[11px] font-bold text-ink/70">
          Showing {filteredRecords.length} of {ANALYSIS_HISTORY_RECORDS.length}
        </span>
      </div>

      {/* Filters & Sort */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker md:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by project name or source..."
            aria-label="Search analysis history"
            className="w-full rounded-full border-[1.5px] border-ink bg-white py-2 pl-9 pr-4 font-ui text-xs font-medium text-ink placeholder:text-ink/50"
          />
        </div>

        <select
          aria-label="Filter by date range"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
          className="rounded-full border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
        >
          <option value="all">Date: All Time</option>
          <option value="today">Date: Today</option>
          <option value="7days">Date: Last 7 Days</option>
          <option value="30days">Date: Last 30 Days</option>
        </select>

        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-full border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
        >
          <option value="all">Project: All</option>
          {ALL_PROJECTS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="w-1/2 rounded-full border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
          >
            <option value="all">Status: All</option>
            <option value="Needs Clarification">Needs Clarification</option>
            <option value="In Progress">In Progress</option>
            <option value="Brief Draft">Brief Draft</option>
          </select>

          <select
            aria-label="Sort analysis history"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            className="w-1/2 rounded-full border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </div>
      </div>

      {/* Loading Skeleton, Empty/No Results, or Table */}
      {showSkeleton ? (
        <div
          aria-label="Loading analysis history"
          className="space-y-3 rounded-lg border-2 border-ink bg-white p-5 shadow-card"
        >
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="h-11 w-full animate-pulse rounded-md bg-cream-2"
            />
          ))}
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            {searchQuery
              ? "NO MATCHING ANALYSIS RECORDS"
              : "NO ANALYSIS HISTORY FOR THIS FILTER"}
          </p>
          <p className="mt-1 font-ui text-xs text-ink/75">
            Adjust your search or filter selections to view illustrative analysis runs.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setDateRange("all");
              setProjectFilter("all");
              setStatusFilter("all");
            }}
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <AnalysisHistoryTable records={filteredRecords} />
      )}
    </AppShell>
  );
};
