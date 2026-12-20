import type { AppRole } from "@/lib/auth";

export type NavItem = { href: string; key: string; icon: string; roles: AppRole[] };
export type NavGroup = { key: string; items: NavItem[] };

const SA: AppRole = "super_admin";
const CM: AppRole = "commercial_manager";
const OM: AppRole = "operations_manager";
const FM: AppRole = "finance_manager";

// Bitta qator (single) yoki ochiladigan guruh. Guruh ichidagi bo'limlar faqat guruh bosilganda ko'rinadi.
export const NAV: (NavGroup & { single?: boolean; icon?: string })[] = [
  { key: "nav.dashboard", single: true, items: [
    { href: "/dashboard", key: "nav.dashboard", icon: "LayoutDashboard", roles: [SA, CM, OM, FM] },
  ]},
  { key: "nav.map", single: true, items: [
    { href: "/map", key: "nav.map", icon: "Globe", roles: [SA, CM, OM] },
  ]},
  { key: "nav.group.clients", icon: "Users", items: [
    { href: "/crm", key: "nav.crm", icon: "Handshake", roles: [SA, CM] },
    { href: "/customers", key: "nav.customers", icon: "Users", roles: [SA, CM, OM] },
    { href: "/subscriptions", key: "nav.subscriptions", icon: "CalendarCheck", roles: [SA, CM, OM, FM] },
    { href: "/tariffs", key: "nav.tariffs", icon: "Tags", roles: [SA, CM, FM] },
    { href: "/contracts", key: "nav.contracts", icon: "FileSignature", roles: [SA, CM, FM] },
  ]},
  { key: "nav.group.places", icon: "Building2", items: [
    { href: "/regions", key: "nav.regions", icon: "Map", roles: [SA, CM, OM] },
    { href: "/buildings", key: "nav.buildings", icon: "Building2", roles: [SA, CM, OM] },
    { href: "/apartments", key: "nav.apartments", icon: "DoorOpen", roles: [SA, CM, OM] },
  ]},
  { key: "nav.group.ops", icon: "Moon", items: [
    { href: "/tasks", key: "nav.tasks", icon: "ListChecks", roles: [SA, OM] },
    { href: "/employees", key: "nav.employees", icon: "IdCard", roles: [SA, OM, FM] },
    { href: "/attendance", key: "nav.attendance", icon: "Clock", roles: [SA, OM] },
    { href: "/problems", key: "nav.problems", icon: "TriangleAlert", roles: [SA, OM] },
    { href: "/complaints", key: "nav.complaints", icon: "MessageSquareWarning", roles: [SA, OM, CM] },
  ]},
  { key: "nav.group.finance", icon: "Wallet", items: [
    { href: "/payments", key: "nav.payments", icon: "Wallet", roles: [SA, FM] },
    { href: "/kpi", key: "nav.kpi", icon: "Trophy", roles: [SA, FM, OM] },
    { href: "/income", key: "nav.income", icon: "TrendingUp", roles: [SA, FM] },
    { href: "/expenses", key: "nav.expenses", icon: "TrendingDown", roles: [SA, FM] },
    { href: "/pnl", key: "nav.pnl", icon: "Scale", roles: [SA, FM] },
  ]},
  { key: "nav.group.admin", icon: "FolderLock", items: [
    { href: "/documents", key: "nav.documents", icon: "FolderLock", roles: [SA, FM, OM] },
    { href: "/reports", key: "nav.reports", icon: "FileBarChart", roles: [SA, FM, OM, CM] },
    { href: "/audit", key: "nav.audit", icon: "ShieldCheck", roles: [SA] },
  ]},
  { key: "nav.settings", single: true, items: [
    { href: "/settings", key: "nav.settings", icon: "Settings", roles: [SA] },
  ]},
];

export function navFor(role: AppRole) {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
}
