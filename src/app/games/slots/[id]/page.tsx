import { notFound } from "next/navigation";
import { SLOT_MACHINES, VIDEO_SLOT_MACHINES } from "@/lib/slotMachines";
import SlotGame from "./SlotGame";
import VideoSlotGame from "./VideoSlotGame";

export async function generateStaticParams() {
  return [
    ...SLOT_MACHINES.map((m) => ({ id: m.id })),
    ...VIDEO_SLOT_MACHINES.map((m) => ({ id: m.id })),
  ];
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const classic = SLOT_MACHINES.find((m) => m.id === id);
  if (classic) return <SlotGame config={classic} />;

  const video = VIDEO_SLOT_MACHINES.find((m) => m.id === id);
  if (video) return <VideoSlotGame config={video} />;

  notFound();
}
