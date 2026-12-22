import type { Query } from "@/api/types";

export function formatBuilderQuery(builder: Query): string {
  const head = builder.where?.length ? `${builder.from} where ${builder.where.join(" and ")}` : builder.from;
  const tail: string[] = [];
  if (builder.measures?.length) tail.push(builder.measures.join(", "));
  if (builder.by?.length) tail.push(`by ${builder.by.join(", ")}`);
  if (builder.bucket) tail.push(`every ${builder.bucket}`);
  if (builder.sort) tail.push(`sort ${builder.sort}`);
  else if (builder.measures?.length && builder.limit) tail.push("sort count");
  if (builder.limit) tail.push(`limit ${builder.limit}`);
  return tail.length ? `${head} | ${tail.join(" ")}` : head;
}
