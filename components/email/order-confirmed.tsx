import { Body, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

const brand = "#e10600";

export default function OrderConfirmed({ orderNumber, customerName, pickup }: { orderNumber: string; customerName: string; pickup: boolean }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Your Meat Shop order {orderNumber} is confirmed</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#1a1a1a", fontSize: 22, margin: "0 0 16px" }}>Order confirmed</Heading>
          <Text style={{ color: "#1a1a1a", fontSize: 15 }}>Hi {customerName}, we&apos;ve confirmed your order <strong>{orderNumber}</strong> and started getting it ready.</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>We&apos;ll let you know the moment it&apos;s {pickup ? "ready for pickup" : "out for delivery"}.</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>You can follow your order any time by logging in to your account.</Text>
        </Container>
      </Body>
    </Html>
  );
}
