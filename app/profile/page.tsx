import type { Metadata } from "next";
import { ProfileClient } from "./ui";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return <ProfileClient />;
}
