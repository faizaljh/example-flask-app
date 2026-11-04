"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

const directLabels: Record<string, string> = {
  tickets: "All Tickets",
  "my-tickets": "My Tickets",
  feedback: "Feedback",
  discussion: "Discussion",
  reports: "Reports",
};

const nestedLabels: Record<string, Record<string, string>> = {
  admin: {
    settings: "System Settings",
    release: "Web Release",
    users: "User Management",
    feedback: "Feedback Review",
    develop: "Development",
  },
  preferences: {
    profile: "Profile",
    algorithm: "Assignment Algorithm",
  },
};

export default function DashboardBreadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean).slice(1);
  const items = [{ href: "/dashboard", label: "Overview" }];

  if (segments[0] === "admin") {
    items.push({ href: "/dashboard/admin", label: "Administration" });
    if (segments[1]) {
      items.push({
        href: `/dashboard/admin/${segments[1]}`,
        label: nestedLabels.admin[segments[1]] ?? segments[1],
      });
    }
  } else if (segments[0] === "preferences") {
    items.push({ href: "/dashboard/preferences", label: "Preferences" });
    if (segments[1]) {
      items.push({
        href: `/dashboard/preferences/${segments[1]}`,
        label: nestedLabels.preferences[segments[1]] ?? segments[1],
      });
    }
  } else if (segments[0]) {
    items.push({
      href: `/dashboard/${segments[0]}`,
      label: directLabels[segments[0]] ?? segments[0],
    });
  }

  return (
    <Breadcrumb className="mb-5">
      <BreadcrumbList>
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;
          return (
            <Fragment key={item.href}>
              {index > 0 ? <BreadcrumbSeparator /> : null}
              <BreadcrumbItem>
                {isCurrent ? (
                  <BreadcrumbPage>{item.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={item.href}>{item.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
