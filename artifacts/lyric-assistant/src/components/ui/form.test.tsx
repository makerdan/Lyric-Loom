import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { Form, FormField, FormItem, FormMessage } from "./form";

/**
 * Regression guard for task #882 / task #991: FormMessage must always carry
 * `select-text` so users can copy validation error text.
 *
 * FormMessage requires a full react-hook-form context to render
 * (FormProvider → FormField → FormItem → FormMessage), so it was skipped
 * in the task #928 batch. This file provides the missing coverage.
 */

function Wrapper({ message }: { message: string }) {
  const form = useForm<{ name: string }>();
  return (
    <Form {...form}>
      <FormField
        control={form.control}
        name="name"
        render={() => (
          <FormItem>
            <FormMessage>{message}</FormMessage>
          </FormItem>
        )}
      />
    </Form>
  );
}

describe("FormMessage — select-text regression (task #882 / #991)", () => {
  it("renders with select-text class", () => {
    const { getByText } = render(<Wrapper message="Name is required" />);
    expect(getByText("Name is required").className).toContain("select-text");
  });

  it("does not have select-none class", () => {
    const { getByText } = render(<Wrapper message="Name is required" />);
    expect(getByText("Name is required").className).not.toContain("select-none");
  });
});
