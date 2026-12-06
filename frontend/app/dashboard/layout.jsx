import { AppLayout, AuthGuard } from "@/components/layout";
import { AuthProvider } from "@/lib/auth";

export const metadata = {
  title: "Dashboard",
  description: "CampusFlow dashboard and management interface",
};

export default function DashboardLayout({ children }) {
  return (
    <AuthProvider>
      <div className="dashboard-theme min-h-screen bg-[var(--dash-canvas)] text-[var(--dash-text)]">
        <AuthGuard>
          <AppLayout>{children}</AppLayout>
        </AuthGuard>
      </div>
    </AuthProvider>
  );
}
