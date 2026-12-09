import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components";

const brand = "#c8151d";

export default function VerifyEmail({ name, url }: { name: string; url: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Confirm your email to finish signing up</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#2a2322", fontSize: 22, margin: "0 0 16px" }}>Confirm your email</Heading>
          <Text style={{ color: "#2a2322", fontSize: 15 }}>Hi {name}, tap the button below to confirm your email and start shopping.</Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={url} style={{ backgroundColor: brand, color: "#ffffff", borderRadius: 999, padding: "12px 28px", fontWeight: 600 }}>
              Confirm email
            </Button>
          </Section>
          <Text style={{ color: "#2a2322", fontSize: 13 }}>Or open this link: <Link href={url}>{url}</Link></Text>
          <Text style={{ color: "#6b5f5b", fontSize: 13 }}>The link works for 24 hours. If you did not sign up, you can ignore this email.</Text>
        </Container>
      </Body>
    </Html>
  );
}
