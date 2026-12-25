"use client";

import { Plus } from "lucide-react";
import { Control } from "react-hook-form";
import type { FormData } from "../schemas";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

interface AddItemFormProps {
  control: Control<FormData>;
  addItemAction: () => void;
}

export function AddItemForm({ control, addItemAction }: AddItemFormProps) {
  return (
    <Card className="print:hidden">
      <CardHeader>
        <CardTitle>Add Item</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="w-full sm:w-auto sm:flex-1">
            <FormField
              control={control}
              name="itemName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Item Name</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      className="max-sm:h-11"
                      placeholder="Enter item name"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <div className="flex w-full items-end gap-4 sm:w-auto">
            <div className="min-w-0 flex-1 sm:w-32 sm:flex-none">
              <FormField
                control={control}
                name="itemPrice"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Price ($)</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        className="max-sm:h-11"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <Button
              type="button"
              onClick={addItemAction}
              className="shrink-0 max-sm:h-11"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Item
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
