import {
  Bell,
  CheckCircle2,
  CircleAlert,
  Info,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { Alert } from "@/src/components/ui/alert";
import { Button } from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import { Toast } from "@/src/components/ui/toast";

export function FeedbackSections() {
  return (
    <>
      <Card
        bordered
        borderColor="separator"
        contentAlign="stretch"
        description="Inline alert is still available as a component."
        title="Alert"
        variant="secondary"
      >
        <Alert
          bordered
          borderColor="success"
          description="This is the normal Alert component preview."
          icon={<CheckCircle2 size={20} />}
          status="success"
          title="Inline alert"
        />
      </Card>

      <Card
        bordered
        borderColor="accent"
        contentAlign="start"
        contentClassName="flex-wrap"
        contentDirection="row"
        description="Alert events go through Toast.alert."
        title="Alert via Toast"
        variant="secondary"
      >
        <Button
          startContent={<Info size={18} />}
          variant="primary"
          onPress={() =>
            Toast.alert({
              description: "System is ready.",
              status: "accent",
              title: "Accent alert",
            })
          }
        >
          Accent
        </Button>
        <Button
          startContent={<CheckCircle2 size={18} />}
          variant="primary"
          onPress={() =>
            Toast.alert({
              description: "Data check completed.",
              status: "success",
              title: "Success alert",
            })
          }
        >
          Success
        </Button>
        <Button
          startContent={<TriangleAlert size={18} />}
          variant="outline"
          onPress={() =>
            Toast.alert({
              description: "Some items need another review.",
              status: "warning",
              title: "Warning alert",
            })
          }
        >
          Warning
        </Button>
        <Button
          startContent={<CircleAlert size={18} />}
          variant="danger"
          onPress={() =>
            Toast.alert({
              description: "Something went wrong.",
              status: "danger",
              title: "Danger alert",
            })
          }
        >
          Danger
        </Button>
      </Card>

      <Card
        bordered
        borderColor="accent"
        contentAlign="start"
        contentClassName="flex-wrap"
        contentDirection="row"
        description="Press a button to show each toast style."
        title="Toast"
        variant="secondary"
      >
        <Button
          startContent={<Bell size={18} />}
          variant="primary"
          onPress={() =>
            Toast.info("Info toast", {
              description: "Called through the central Toast class.",
            })
          }
        >
          Info
        </Button>
        <Button
          startContent={<ShieldCheck size={18} />}
          variant="primary"
          onPress={() =>
            Toast.success("Success toast", {
              description: "Called through Toast.success.",
            })
          }
        >
          Success
        </Button>
        <Button
          variant="outline"
          onPress={() =>
            Toast.warning("Warning toast", {
              description: "Called through Toast.warning.",
            })
          }
        >
          Warning
        </Button>
        <Button
          variant="danger"
          onPress={() =>
            Toast.danger("Danger toast", {
              description: "Called through Toast.danger.",
            })
          }
        >
          Danger
        </Button>
      </Card>
    </>
  );
}
