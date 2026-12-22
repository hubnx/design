<Frame name="Conference poster" w={1056} h={1632} flex="col" p={64} gap={36} bg="#0B1220">
  <Frame name="Top bar?" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Frame name="Edition badge" w="hug" h="hug" py={10} px={22} rounded={999} bg="#38BDF8">
      <Text name="Edition" size={20} font="Titillium Web" weight={700} letterSpacing="8%" color="#0B1220">ANNUAL CONFERENCE</Text>
    </Frame>
    <Text name="Capacity?" size={22} font="Titillium Web" weight={600} color="#CBD5E1">450 seats · Two days</Text>
  </Frame>
  <Frame name="Hero" w="fill" h="hug" flex="col" gap={16}>
    <Text name="Headline" w="fill" size={108} font="Space Grotesk" weight={700} lineHeight="96%" color="#F8FAFC">Northstar Systems Summit</Text>
    <Text name="Tagline?" w="fill" size={28} font="Titillium Web" weight={400} lineHeight="135%" color="#CBD5E1">Two days of talks on resilient architecture, interface craft, and open tools.</Text>
  </Frame>
  <Frame name="Program ⇄" w="fill" h="fill" flex="row" gap={28}>
    <Rectangle name="Keynote photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#38BDF8', 0], ['#6366F1', 0.55], ['#1E1B4B', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Details" w="fill" h="fill" flex="col" gap={22} justify="center">
      <Frame name="When card" w="fill" h="fill" flex="col" p={28} gap={8} rounded={20} bg="#131F36" justify="center">
        <Text name="When label?" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing="8%" color="#38BDF8">DATE &amp; HOURS</Text>
        <Text name="Dates" w="fill" size={34} font="Space Grotesk" weight={700} color="#F8FAFC">Oct 14–15, 2027</Text>
        <Text name="Hours" w="fill" size={22} font="Titillium Web" weight={400} color="#CBD5E1">9:00 am – 5:30 pm</Text>
      </Frame>
      <Frame name="Where card" w="fill" h="fill" flex="col" p={28} gap={8} rounded={20} bg="#131F36" justify="center">
        <Text name="Where label?" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing="8%" color="#38BDF8">VENUE</Text>
        <Text name="Venue" w="fill" size={32} font="Space Grotesk" weight={700} color="#F8FAFC">Bell Harbor, Pier 66</Text>
        <Text name="City" w="fill" size={22} font="Titillium Web" weight={400} color="#CBD5E1">2211 Tansy Way, Seattle</Text>
      </Frame>
      <Frame name="Tracks?" w="fill" h="fill" flex="col" p={28} gap={8} rounded={20} bg="#131F36" justify="center">
        <Text name="Tracks label" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing="8%" color="#38BDF8">KEYNOTE SPEAKERS</Text>
        <Text name="Speakers" w="fill" size={24} font="Titillium Web" weight={600} lineHeight="145%" color="#F8FAFC">Priya Nair · Devon Brooks{"\n"}Kenji Sato · Hannah Lind</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" py={24} px={32} rounded={20} bg="#38BDF8">
    <Text name="Website" size={28} font="Space Grotesk" weight={700} color="#0B1220">northstarsummit.example</Text>
    <Text name="Price" size={26} font="Titillium Web" weight={700} color="#0B1220">Early pass $190</Text>
  </Frame>
</Frame>
