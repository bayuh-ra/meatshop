import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components";

const brand = "#e10600";

export default function PasswordReset({ url }: { url: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Reset your Meat Shop password</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#1a1a1a", fontSize: 22, margin: "0 0 16px" }}>Reset your password</Heading>
          <Text style={{ color: "#1a1a1a", fontSize: 15 }}>We received a request to reset the password for your Meat Shop account.</Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={url} style={{ backgroundColor: brand, color: "#ffffff", borderRadius: 999, padding: "12px 28px", fontWeight: 600 }}>
              Reset password
            </Button>
          </Section>
          <Text style={{ color: "#1a1a1a", fontSize: 13 }}>Or open this link: <Link href={url}>{url}</Link></Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>This link expires in 1 hour and works once.</Text>
          <Text style={{ color: "#6b6360", fontSize: 13 }}>If you did not ask for this, you can ignore this email.</Text>
        </Container>
      </Body>
    </Html>
  );
}
