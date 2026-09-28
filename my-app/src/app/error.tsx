"use client";

import { Component } from "react";

import { Button, Card } from "@/components/ui";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default class ErrorPage extends Component<ErrorPageProps> {
  componentDidMount() {
    // eslint-disable-next-line no-console
    console.error(this.props.error);
  }

  componentDidUpdate(previousProps: ErrorPageProps) {
    if (previousProps.error !== this.props.error) {
      // eslint-disable-next-line no-console
      console.error(this.props.error);
    }
  }

  render() {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg items-center px-6">
        <Card
          description="The page could not be displayed."
          title="Something went wrong"
        >
          <Button variant="primary" onPress={this.props.reset}>
            Try again
          </Button>
        </Card>
      </div>
    );
  }
}
