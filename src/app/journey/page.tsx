import { JourneyFlow } from "@/components/journey/JourneyFlow";
import { PreviewFrame } from "@/components/preview/PreviewFrame";

export default function JourneyPage() {
  return (
    <PreviewFrame backHref="/" backLabel="어디쯤" title="대중교통">
      <JourneyFlow />
    </PreviewFrame>
  );
}
