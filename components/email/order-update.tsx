import { Body, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

export type OrderUpdateCopy = {
  /** Ends "Your Meat Shop order <number> …" in the inbox preview. */
  preview: string;
  heading: string;
  /** The sentence reads "Hi <name>, <before> <number> <after>". */
  before: string;
  after: string;
  note: string;
};

/** The order emails that differ only in their words, laid out like the confirmed and out-for-delivery ones. */
export default function OrderUpdate({ orderNumber, customerName, copy }: { orderNumber: string; customerName: string; copy: OrderUpdateCopy }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{`Your Meat Shop order ${orderNumber} ${copy.preview}`}</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#1a1a1a", fontSize: 22, margin: "0 0 16px" }}>{copy.heading}</Heading>
          <Text style={{ color: "#1a1a1a", fontSize: 15 }}>Hi {customerName}, {copy.before} <strong>{orderNumber}</strong> {copy.after}</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>{copy.note}</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>You can follow your order any time by logging in to your account.</Text>
        </Container>
      </Body>
    </Html>
  );
}
