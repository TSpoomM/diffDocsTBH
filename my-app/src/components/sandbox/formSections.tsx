import { Send, Search, Sparkles } from "lucide-react";
import { Autocomplete } from "@/src/components/ui/autocomplete";
import { Button } from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Select } from "@/src/components/ui/select";
import { Toast } from "@/src/components/ui/toast";
import { productOptions, statusOptions } from "@/src/components/sandbox/fixtures";

export function FormSections() {
  return (
    <>
      <Card
        bordered
        borderColor="accent"
        borderWidth="medium"
        contentAlign="center"
        contentClassName="flex-wrap"
        contentDirection="row"
        description="Try variants, border colors, radius, and icon props."
        title="Button"
        variant="secondary"
      >
        <Button bordered borderColor="accent" variant="primary">
          primary
        </Button>
        <Button bordered borderColor="separator" variant="secondary">
          secondary
        </Button>
        <Button bordered borderColor="danger" variant="danger">
          danger
        </Button>
        <Button bordered borderColor="foreground" variant="ghost">
          ghost
        </Button>
        <Button bordered borderColor="warning" variant="outline">
          outline
        </Button>
        <Button
          borderColor="success"
          borderRadius="full"
          startContent={<Sparkles size={18} />}
          variant="primary"
        >
          with icon
        </Button>
      </Card>

      <Card
        bordered
        borderColor="separator"
        contentAlign="stretch"
        description="Try content alignment, footer, and action props."
        footer="Footer text"
        actions={
          <Button size="sm" startContent={<Send size={16} />} variant="primary">
            Save
          </Button>
        }
        title="Card"
        variant="secondary"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-accent bg-accent-soft p-4 text-accent">
            primary
          </div>
          <div className="rounded-lg border border-success bg-success-soft p-4 text-success">
            success
          </div>
          <div className="rounded-lg border border-warning bg-warning-soft p-4 text-warning">
            warning
          </div>
        </div>
      </Card>

      <Card
        bordered
        borderColor="accent"
        contentAlign="stretch"
        description="Try normal input, prefix/suffix, and textarea."
        title="Input"
        variant="secondary"
      >
        <Input
          bordered
          borderColor="accent"
          description="Description text under the input."
          label="Batch name"
          placeholder="BATCH-1001"
          prefix={<Search size={18} />}
        />
        <Input
          bordered
          borderColor="separator"
          label="Score"
          placeholder="95.8"
          suffix="%"
        />
        <Input
          bordered
          borderColor="success"
          isMultiline
          label="Note"
          placeholder="Type a test note..."
          rows={4}
        />
      </Card>

      <Card
        bordered
        borderColor="accent"
        contentAlign="stretch"
        description="Type in the box to filter options."
        title="Autocomplete"
        variant="secondary"
      >
        <Autocomplete
          bordered
          borderColor="accent"
          description="This is our wrapper, so typing works directly in the field."
          label="Product"
          options={productOptions}
          placeholder="Search product..."
          onSelectionChange={(key, option) => {
            if (!option || Array.isArray(option)) {
              return;
            }

            Toast.info(`Selected ${option.label}`, {
              description: `Option key: ${String(key)}`,
            });
          }}
        />
      </Card>

      <Card
        bordered
        borderColor="separator"
        contentAlign="stretch"
        description="Choose an option from the dropdown."
        title="Select"
        variant="secondary"
      >
        <Select
          bordered
          borderColor="accent"
          description="Selection also triggers a toast."
          label="Status"
          options={statusOptions}
          placeholder="Choose status"
          onSelectionChange={(key, option) =>
            Toast.alert({
              description: option?.description,
              status:
                key === "pass"
                  ? "success"
                  : key === "fail"
                    ? "danger"
                    : "warning",
              title: `Selected ${option?.label ?? key}`,
            })
          }
        />
      </Card>
    </>
  );
}
