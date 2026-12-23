<Frame name="Class or workshop" w={816} h={1056} flex="col" p={56} gap={28} bg="#111827">
  <Frame name="Top bar?" w="fill" h="hug" flex="row" justify="between" items="center">
    <Frame name="Badge" w="hug" h="hug" py={10} px={20} rounded={999} bg="#5EEAD4">
      <Text name="Badge text" size={18} font="Space Grotesk" weight={700} color="#111827">HANDS-ON WORKSHOP</Text>
    </Frame>
    <Text name="Seats?" size={20} font="Titillium Web" weight={600} color="#5EEAD4">Beginner friendly · 12 seats</Text>
  </Frame>
  <Frame name="Intro" w="fill" h="hug" flex="col" gap={14}>
    <Text name="Headline" w="fill" size={72} font="Space Grotesk" weight={700} lineHeight="100%" color="#F9FAFB">Intro to Linocut Printmaking</Text>
    <Text name="Summary?" w="fill" size={24} font="Titillium Web" weight={400} lineHeight="140%" color="#CBD5E1">Carve your first block and pull a small edition of two-color posters to take home.</Text>
  </Frame>
  <Frame name="Content ⇄" w="fill" h="fill" flex="row" gap={24}>
    <Rectangle name="Studio photo?" w="fill" h="fill" rounded={20} fills={[linearGradient([['#38BDF8', 0], ['#818CF8', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Info ⇄" w="fill" h="fill" flex="col" gap={18}>
      <Frame name="When card" w="fill" h="fill" flex="col" p={24} gap={6} rounded={16} bg="#1F2937" justify="center">
        <Text name="When label?" w="fill" size={16} font="Titillium Web" weight={700} color="#5EEAD4">DATE &amp; TIME</Text>
        <Text name="When" w="fill" size={26} font="Space Grotesk" weight={700} color="#F9FAFB">Saturday, June 19</Text>
        <Text name="Hours" w="fill" size={20} font="Titillium Web" weight={400} color="#CBD5E1">1:00 pm – 4:30 pm</Text>
      </Frame>
      <Frame name="Where card" w="fill" h="fill" flex="col" p={24} gap={6} rounded={16} bg="#1F2937" justify="center">
        <Text name="Where label?" w="fill" size={16} font="Titillium Web" weight={700} color="#5EEAD4">PLACE &amp; SUPPLIES</Text>
        <Text name="Where" w="fill" size={24} font="Space Grotesk" weight={700} color="#F9FAFB">Foundry Arts, Room 2B</Text>
        <Text name="Supplies" w="fill" size={20} font="Titillium Web" weight={400} color="#CBD5E1">All tools &amp; paper included</Text>
      </Frame>
      <Frame name="Host card?" w="fill" h="hug" flex="col" py={16} px={24} rounded={16} bg="#1F2937">
        <Text name="Instructor?" w="fill" size={19} font="Titillium Web" weight={400} color="#CBD5E1">Taught by Nadia Okafor, local printmaker</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="CTA" w="fill" h="hug" flex="row" justify="between" items="center" py={20} px={28} rounded={16} bg="#5EEAD4">
    <Text name="Register" size={24} font="Space Grotesk" weight={700} color="#111827">Sign up at the front desk</Text>
    <Text name="Price" size={22} font="Titillium Web" weight={700} color="#111827">$45 per seat</Text>
  </Frame>
</Frame>
