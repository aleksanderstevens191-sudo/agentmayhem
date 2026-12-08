import { useLocation, useNavigate } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";

import { SidebarMenuButton, useSidebar } from "../ui/sidebar";

/** Opens the Personal Agent Pool, the feed shared by all of the user's agents. */
export function SidebarAgentPoolLink() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const active = useLocation({ select: (location) => location.pathname === "/agent-pool" });
  return (
    <SidebarMenuButton
      isActive={active}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/agent-pool" });
      }}
    >
      <UsersIcon />
      <span>Personal Agent Pool</span>
    </SidebarMenuButton>
  );
}
