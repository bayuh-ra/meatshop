import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components";

const brand = "#c8151d";

export default function StaffInvite({ name, url }: { name: string; url: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>You have been added to the Meat Shop team</Preview>
      <Body style={{ backgroundColor: "#f5f1ec", fontFamily: "Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 32, maxWidth: 480 }}>
          <Heading style={{ color: "#2a2322", fontSize: 22, margin: "0 0 16px" }}>Welcome, {name}</Heading>
          <Text style={{ color: "#2a2322", fontSize: 15 }}>An account has been created for you on the Meat Shop staff dashboard. Confirm your email to activate it.</Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={url} style={{ backgroundColor: brand, color: "#ffffff", borderRadius: 999, padding: "12px 28px", fontWeight: 600 }}>
              Confirm email
            </Button>
          </Section>
          <Text style={{ color: "#2a2322", fontSize: 13 }}>Or open this link: <Link href={url}>{url}</Link></Text>
          <Text style={{ color: "#2a2322", fontSize: 14 }}>The link works for 24 hours. To sign in later, ask your admin for your temporary password.</Text>
        </Container>
      </Body>
    </Html>
  );
}
