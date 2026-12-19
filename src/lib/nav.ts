import type { AppRole } from "@/lib/auth";

export type NavItem = { href: string; key: string; icon: string; roles: AppRole[] };
export type NavGroup = { key: string; items: NavItem[] };

const SA: AppRole = "super_admin";
const CM: AppRole = "commercial_manager";
const OM: AppRole = "operations_manager";
const FM: AppRole = "finance_manager";

export const NAV: NavGroup[] = [
  { key: "nav.group.main", items: [
    { href: "/dashboard", key: "nav.dashboard", icon: "LayoutDashboard", roles: [SA, CM, OM, FM] },
    { href: "/crm", key: "nav.crm", icon: "Handshake", roles: [SA, CM] },
    { href: "/regions", key: "nav.regions", icon: "Map", roles: [SA, CM, OM] },
    { href: "/buildings", key: "nav.buildings", icon: "Building2", roles: [SA, CM, OM] },
    { href: "/apartments", key: "nav.apartments", icon: "DoorOpen", roles: [SA, CM, OM] },
    { href: "/customers", key: "nav.customers", icon: "Users", roles: [SA, CM, OM] },
    { href: "/subscriptions", key: "nav.subscriptions", icon: "CalendarCheck", roles: [SA, CM, OM, FM] },
    { href: "/tariffs", key: "nav.tariffs", icon: "Tags", roles: [SA, CM, FM] },
    { href: "/payments", key: "nav.payments", icon: "Wallet", roles: [SA, FM] },
  ]},
  { key: "nav.group.ops", items: [
    { href: "/employees", key: "nav.employees", icon: "IdCard", roles: [SA, OM, FM] },
    { href: "/attendance", key: "nav.attendance", icon: "Clock", roles: [SA, OM] },
    { href: "/tasks", key: "nav.tasks", icon: "ListChecks", roles: [SA, OM] },
    { href: "/problems", key: "nav.problems", icon: "TriangleAlert", roles: [SA, OM] },
    { href: "/complaints", key: "nav.complaints", icon: "MessageSquareWarning", roles: [SA, OM, CM] },
  ]},
  { key: "nav.group.finance", items: [
    { href: "/kpi", key: "nav.kpi", icon: "Trophy", roles: [SA, FM, OM] },
    { href: "/income", key: "nav.income", icon: "TrendingUp", roles: [SA, FM] },
    { href: "/expenses", key: "nav.expenses", icon: "TrendingDown", roles: [SA, FM] },
    { href: "/pnl", key: "nav.pnl", icon: "Scale", roles: [SA, FM] },
  ]},
  { key: "nav.group.admin", items: [
    { href: "/contracts", key: "nav.contracts", icon: "FileSignature", roles: [SA, CM, FM] },
    { href: "/documents", key: "nav.documents", icon: "FolderLock", roles: [SA, FM, OM] },
    { href: "/reports", key: "nav.reports", icon: "FileBarChart", roles: [SA, FM, OM, CM] },
    { href: "/audit", key: "nav.audit", icon: "ShieldCheck", roles: [SA] },
    { href: "/settings", key: "nav.settings", icon: "Settings", roles: [SA] },
  ]},
];

export function navFor(role: AppRole): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
}
