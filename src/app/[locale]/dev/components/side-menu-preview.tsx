"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { MenuItem, MenuLabel, SideMenu } from "@/components/ds";

/** Opens the SideMenu with sample items (preview page only, not translated). */
export function SideMenuPreview({ label }: { label: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="touch" variant="outline" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <SideMenu
        id={id}
        open={open}
        onClose={() => setOpen(false)}
        title="Menu"
        closeLabel="Close"
        navLabel="Preview navigation"
        footer={
          <Button size="primary" className="w-full">
            Sign in
          </Button>
        }
      >
        <MenuItem href="/tournaments" active>
          Tournaments
        </MenuItem>
        <MenuItem href="/wsa">WSA ranking</MenuItem>
        <MenuItem href="/score">Scoring</MenuItem>
        <MenuLabel>Admin</MenuLabel>
        <MenuItem href="/admin/users">Users</MenuItem>
      </SideMenu>
    </>
  );
}
