import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { CompassIcon, CrossIcon, DollarSignIcon } from "lucide-react";
import { mountHud, setRoom, type Room } from "./main.ts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const rooms: { value: Room; label: string; Icon: typeof CrossIcon }[] = [
  { value: "Health", label: "Health", Icon: CrossIcon },
  { value: "Journey", label: "Journey", Icon: CompassIcon },
  { value: "Money", label: "Money", Icon: DollarSignIcon },
];

function App() {
  useEffect(() => {
    void mountHud();
  }, []);

  function changeRoom(value: string | number) {
    const next = value as Room;
    setRoom(next);
  }

  return (
    <Tabs defaultValue="Journey" onValueChange={changeRoom} className="nav-shell">
      <TabsList className="nav" aria-label="Human HUD">
        {rooms.map(({ value, label, Icon }) => (
          <TabsTrigger key={value} value={value} className="room" aria-label={label}>
            <Icon className="icon" aria-hidden="true" />
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="Health" className="hidden" />
      <TabsContent value="Journey" className="hidden" />
      <TabsContent value="Money" className="hidden" />
      <div id="app" />
    </Tabs>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
