import { Credits } from "@/components/hub/credits";
import { DeviceCheck } from "@/components/hub/device-check";
import { ToolGrid } from "@/components/hub/tool-grid";
import { Stage } from "@/components/stage/stage";

export default function StudioPage() {
  return (
    <div className="mx-auto max-w-[1280px] pt-5 lg:pt-7">
      <Stage />
      <section aria-labelledby="tools" className="mt-16 md:mt-24">
        <h2 id="tools" className="mb-7 max-w-[20ch] text-[32px] leading-[1.04] font-extrabold tracking-[-0.04em] md:text-[44px]">Seven tools on one timeline</h2>
        <ToolGrid />
      </section>
      <DeviceCheck />
      <Credits />
    </div>
  );
}
