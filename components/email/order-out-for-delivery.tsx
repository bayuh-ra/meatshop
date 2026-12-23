import { Body, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

export default function OrderOutForDelivery({ orderNumber, customerName }: { orderNumber: string; customerName: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Your Meat Shop order {orderNumber} is on its way</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#1a1a1a", fontSize: 22, margin: "0 0 16px" }}>On its way</Heading>
          <Text style={{ color: "#1a1a1a", fontSize: 15 }}>Hi {customerName}, your order <strong>{orderNumber}</strong> is out for delivery and heading to you now.</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>Please have someone ready to receive it.</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>You can follow your order any time by logging in to your account.</Text>
        </Container>
      </Body>
    </Html>
  );
}
