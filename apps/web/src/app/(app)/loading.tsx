import SlicedWaves from "@/components/backgrounds/sliced-waves";

export default function Loading() {
  return (
    <div className="relative min-h-[calc(100dvh-4rem)] w-full">
      <SlicedWaves className="absolute inset-0" />
    </div>
  );
}
