"use client";

import { Component } from "react";
import type { DateValue } from "react-aria-components";
import { getLocalTimeZone, today } from "@internationalized/date";
import { Button } from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import { DatePicker } from "@/src/components/ui/datePicker";
import { Modal } from "@/src/components/ui/modal";
import { Toast } from "@/src/components/ui/toast";

type OverlaySectionsState = {
  date: DateValue | null;
  isModalOpen: boolean;
};

export class OverlaySections extends Component<object, OverlaySectionsState> {
  state: OverlaySectionsState = {
    date: null,
    isModalOpen: false,
  };

  private setDate = (date: DateValue | null) => {
    this.setState({ date });
  };

  private setModalOpen = (isModalOpen: boolean) => {
    this.setState({ isModalOpen });
  };

  private openModal = () => this.setModalOpen(true);

  private closeModal = () => this.setModalOpen(false);

  private confirmModal = () => {
    this.closeModal();
    Toast.success("ยืนยันแล้ว");
  };

  render() {
    const { date, isModalOpen } = this.state;

    return (
      <>
        <Card
          bordered
          borderColor="accent"
          contentAlign="stretch"
          description="Pick a date up to one year from today."
          title="DatePicker"
          variant="secondary"
        >
          <DatePicker
            description={`Selected: ${date?.toString() ?? "—"}`}
            label="Date"
            maxValue={today(getLocalTimeZone()).add({ years: 1 })}
            value={date}
            onChange={this.setDate}
          />
        </Card>

        <Card
          bordered
          borderColor="separator"
          contentAlign="start"
          description="Controlled dialog with footer actions."
          title="Modal"
          variant="secondary"
        >
          <Button variant="primary" onPress={this.openModal}>
            Open modal
          </Button>
          <Modal
            footer={
              <>
                <Button variant="secondary" onPress={this.closeModal}>
                  ยกเลิก
                </Button>
                <Button variant="primary" onPress={this.confirmModal}>
                  ยืนยัน
                </Button>
              </>
            }
            isOpen={isModalOpen}
            title="Modal title"
            onOpenChange={this.setModalOpen}
          >
            <p>เนื้อหาในหน้าต่าง Modal / Modal body content.</p>
          </Modal>
        </Card>
      </>
    );
  }
}
