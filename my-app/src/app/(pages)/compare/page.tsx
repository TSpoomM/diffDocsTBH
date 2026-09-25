"use client";

import { Component } from "react";
import { Button } from "@/src/components/ui/button";
import { PageHeader } from "@/src/components/layout/pageHeader";
import { application } from "@/src/core/application";
import type { PageResultModel } from "@/src/core/models/compare/pageResult.model";
import { CompareService } from "@/src/core/services/compare/compare.service";
import { downloadTextFile } from "@/src/lib/download";
import { FilePicker } from "@/src/components/compare/filePicker";
import { PageDifferences } from "@/src/components/compare/pageDifferences";

type ComparePageState = {
  mainFile: File | null;
  otherFile: File | null;
  isBusy: boolean;
  status: string;
  error: string;
  results: PageResultModel[] | null;
  /** File names the current results were produced from (used in the report). */
  comparedNames: { main: string; other: string };
};

class ComparePage extends Component<object, ComparePageState> {
  private readonly service = new CompareService();

  state: ComparePageState = {
    mainFile: null,
    otherFile: null,
    isBusy: false,
    status: "",
    error: "",
    results: null,
    comparedNames: { main: "", other: "" },
  };

  componentWillUnmount() {
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.setState({ mainFile });
  };

  private setOtherFile = (otherFile: File | null) => {
    this.setState({ otherFile });
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy } = this.state;

    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
      error: "",
      results: null,
      comparedNames: { main: mainFile.name, other: otherFile.name },
    });

    try {
      const results = await this.service.compare(
        mainFile,
        otherFile,
        (status) => this.setState({ status }),
      );

      this.setState({ results });
    } catch (error) {
      this.setState({
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.setState({ isBusy: false, status: "" });
    }
  };

  private downloadReport = () => {
    const { results, comparedNames } = this.state;

    if (!results) return;

    downloadTextFile(
      "comparison-report.md",
      this.service.report(comparedNames.main, comparedNames.other, results),
      "text/markdown",
    );
  };

  private renderResults(results: PageResultModel[]) {
    const withDifferences = results.filter((r) => r.differences.length > 0);
    const total = withDifferences.reduce(
      (sum, r) => sum + r.differences.length,
      0,
    );
    const summary =
      total === 0
        ? "No differences found."
        : `${total} difference${total > 1 ? "s" : ""} on ${withDifferences.length} of ${results.length} page${results.length > 1 ? "s" : ""}.`;

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <p className="font-semibold">{summary}</p>
          {total > 0 ? (
            <Button variant="secondary" onPress={this.downloadReport}>
              Download report (.md)
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted">
          Pages are matched by number (page N vs page N). OCR can misread
          characters, so check flagged items against the scans.
        </p>
        {withDifferences.map((result) => (
          <PageDifferences key={result.page} result={result} />
        ))}
      </div>
    );
  }

  render() {
    const page = application.pages.getRequired("compare");
    const { mainFile, otherFile, isBusy, status, error, results } = this.state;

    return (
      <div className="flex w-full flex-col gap-6 py-6">
        <PageHeader page={page} />

        <p className="text-muted">
          OCR (English) runs locally in your browser. Files are never uploaded.
        </p>

        <div className="flex flex-col gap-4 md:flex-row">
          <FilePicker
            disabled={isBusy}
            file={mainFile}
            label="Main file (reference)"
            onChange={this.setMainFile}
          />
          <FilePicker
            disabled={isBusy}
            file={otherFile}
            label="File to compare"
            onChange={this.setOtherFile}
          />
        </div>

        <div className="flex items-center gap-4">
          <Button
            isDisabled={!mainFile || !otherFile || isBusy}
            variant="primary"
            onPress={this.run}
          >
            {isBusy ? "Working…" : "Compare"}
          </Button>
          {status ? <span className="text-sm text-muted">{status}</span> : null}
        </div>

        {error ? <p className="text-danger">Error: {error}</p> : null}
        {results ? this.renderResults(results) : null}
      </div>
    );
  }
}

export default ComparePage;
