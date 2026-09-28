"use client";

import type { DateValue } from "react-aria-components";

import { Component } from "react";

import {
  Autocomplete,
  type AutocompleteOption,
  Button,
  Card,
  DatePicker,
  Input,
  Modal,
  Select,
  type SelectOption,
  Toast,
} from "@/components/ui";

const teamOptions: AutocompleteOption[] = [
  { id: "design", label: "Design", description: "Product and visual design" },
  { id: "engineering", label: "Engineering", description: "Web platform team" },
  { id: "operations", label: "Operations", description: "Internal operations" },
  { id: "quality", label: "Quality", description: "Quality assurance" },
];

const statusOptions: SelectOption[] = [
  { id: "draft", label: "Draft", description: "Still being prepared" },
  { id: "review", label: "In review", description: "Waiting for approval" },
  { id: "published", label: "Published", description: "Available to everyone" },
];

type SandboxPageState = {
  date: DateValue | null;
  isModalOpen: boolean;
};

export default class SandboxPage extends Component<object, SandboxPageState> {
  state: SandboxPageState = {
    date: null,
    isModalOpen: false,
  };

  private setDate = (date: DateValue | null) => this.setState({ date });
  private setModalOpen = (isModalOpen: boolean) =>
    this.setState({ isModalOpen });
  private openModal = () => this.setModalOpen(true);
  private closeModal = () => this.setModalOpen(false);

  private saveModal = () => {
    this.closeModal();
    Toast.success("Saved", {
      description: "The modal action completed successfully.",
    });
  };

  render() {
    const { date, isModalOpen } = this.state;

    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
        <header className="flex flex-col gap-2 border-b border-separator pb-6">
          <p className="text-sm font-medium text-accent">Sandbox</p>
          <h1 className="text-3xl font-semibold">Component playground</h1>
          <p className="max-w-2xl text-muted">
            พื้นที่ทดลอง component สำหรับเตรียม UI ของ Compile Docs
          </p>
        </header>

        <section className="grid gap-5 md:grid-cols-2">
          <Card description="Commands and feedback actions." title="Button">
            <div className="flex flex-wrap gap-3">
              <Button
                variant="primary"
                onPress={() => Toast.info("Primary action")}
              >
                Primary
              </Button>
              <Button
                variant="outline"
                onPress={() => Toast.warning("Review required")}
              >
                Outline
              </Button>
              <Button
                variant="danger"
                onPress={() => Toast.danger("Action failed")}
              >
                Danger
              </Button>
            </div>
          </Card>

          <Card
            description="Label, helper text and validation are composed centrally."
            title="Input"
          >
            <Input
              description="Use a name that is easy to recognize."
              label="Project name"
              placeholder="Compile Docs"
            />
          </Card>

          <Card description="Choose from a fixed set of values." title="Select">
            <Select
              fullWidth
              label="Status"
              options={statusOptions}
              placeholder="Choose status"
              onSelectionChange={(_, option) => {
                if (option) Toast.success(String(option.label));
              }}
            />
          </Card>

          <Card
            description="Search within a longer option list."
            title="Autocomplete"
          >
            <Autocomplete
              fullWidth
              label="Team"
              options={teamOptions}
              placeholder="Choose a team"
              searchPlaceholder="Search teams..."
              onChange={(_, option) => {
                if (option) Toast.info(`Selected ${String(option.label)}`);
              }}
            />
          </Card>

          <Card
            description="Composable calendar with controlled state."
            title="Date picker"
          >
            <DatePicker
              description={`Selected: ${date?.toString() ?? "None"}`}
              label="Due date"
              value={date}
              onChange={this.setDate}
            />
          </Card>

          <Card
            description="Overlay state belongs to this page."
            title="Modal and Toast"
          >
            <Button variant="primary" onPress={this.openModal}>
              Open modal
            </Button>
          </Card>
        </section>

        <Modal
          footer={
            <>
              <Button onPress={this.closeModal}>Cancel</Button>
              <Button variant="primary" onPress={this.saveModal}>
                Save
              </Button>
            </>
          }
          isOpen={isModalOpen}
          title="Confirm changes"
          onOpenChange={this.setModalOpen}
        >
          <p className="text-muted">
            This dialog is controlled directly by the page.
          </p>
        </Modal>
      </div>
    );
  }
}
