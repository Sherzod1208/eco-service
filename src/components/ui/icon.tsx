import {
  LayoutDashboard, Handshake, Map, Building2, DoorOpen, Users, CalendarCheck, Tags, Wallet, IdCard, Clock,
  ListChecks, TriangleAlert, MessageSquareWarning, Trophy, TrendingUp, TrendingDown, Scale, FileSignature,
  FolderLock, FileBarChart, ShieldCheck, Settings, Globe, Moon, type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard, Handshake, Map, Building2, DoorOpen, Users, CalendarCheck, Tags, Wallet, IdCard, Clock,
  ListChecks, TriangleAlert, MessageSquareWarning, Trophy, TrendingUp, TrendingDown, Scale, FileSignature,
  FolderLock, FileBarChart, ShieldCheck, Settings, Globe, Moon,
};

export function Icon({ name, className }: { name: string; className?: string }) {
  const C = ICONS[name] ?? LayoutDashboard;
  return <C className={className} />;
}
