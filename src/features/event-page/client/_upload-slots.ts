import { canStartUpload, createSpeedMeter, type Route } from "./_upload-speed";

// Counts the photos being uploaded. A photo gives up its slot once its files are sent, so the next can start while the server finishes it.
export function createUploadSlots() {
  const meter = createSpeedMeter();
  let sending = 0;
  let finishing = 0;
  let bytesPerSecond: number | null = null;

  function take(): { filesSent(): void; done(): void } {
    let stage: "sending" | "finishing" | "done" = "sending";
    sending++;
    const leaveStage = () => {
      if (stage === "sending") sending--;
      if (stage === "finishing") finishing--;
    };
    return {
      filesSent() {
        if (stage !== "sending") return;
        leaveStage();
        stage = "finishing";
        finishing++;
      },
      done() {
        leaveStage();
        stage = "done";
      },
    };
  }

  return {
    meter,
    take,
    inFlight: () => sending + finishing,
    canStart: (route: Route) => canStartUpload({ sending, finishing, bytesPerSecond, route }),
    measured(speed: number) {
      bytesPerSecond = speed;
    },
  };
}
