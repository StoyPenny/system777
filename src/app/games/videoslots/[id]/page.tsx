import { notFound } from "next/navigation";
import { VIDEO_SLOT_MACHINES } from "@/lib/slotMachines";
import VideoSlotGame from "./VideoSlotGame";

export async function generateStaticParams() {
  return VIDEO_SLOT_MACHINES.map((m) => ({ id: m.id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const config = VIDEO_SLOT_MACHINES.find((m) => m.id === id);
  if (!config) notFound();
  return <VideoSlotGame config={config} />;
}
