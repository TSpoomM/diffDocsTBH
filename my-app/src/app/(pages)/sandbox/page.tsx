"use client";

import { Component } from "react";
import { PageHeader } from "@/src/components/layout/pageHeader";
import { application } from "@/src/core/application";
import { FeedbackSections } from "@/src/components/sandbox/feedbackSections";
import { FormSections } from "@/src/components/sandbox/formSections";
import { OverlaySections } from "@/src/components/sandbox/overlaySections";
import { ThemeSections } from "@/src/components/sandbox/themeSections";

class SandboxPage extends Component {
  render() {
    const page = application.pages.getRequired("sandbox");

    return (
      <div className="mx-auto flex w-full flex-col gap-8 py-10">
        <PageHeader page={page} />

        <section className="grid gap-6 lg:grid-cols-2">
          <ThemeSections />
          <FormSections />
          <OverlaySections />
          <FeedbackSections />
        </section>
      </div>
    );
  }
}

export default SandboxPage;
