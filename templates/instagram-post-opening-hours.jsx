<Frame name="Opening hours" w={1080} h={1080} flex="col" p={56} gap={28} bg="#FBF0D9">
  <Frame name="Signboard" w="fill" h="hug" flex="col" px={40} py={32} gap={8} rounded={20} bg="#3B2314" items="center">
    <Text name="Shop name?" size={22} font="DM Sans" weight={700} letterSpacing={3} color="#F5B841" textAlign="center">BRAMBLE STREET BAKERY</Text>
    <Text name="Headline" w="fill" size={104} font="Bebas Neue" weight={400} lineHeight="95%" color="#FBF0D9" textAlign="center">OPENING HOURS</Text>
    <Text name="Tagline?" size={34} font="Caveat" weight={700} color="#F5B841" textAlign="center">Fresh sourdough and coffee from 7 am</Text>
  </Frame>
  <Frame name="Body ⇄" w="fill" h="fill" flex="row" gap={28}>
    <Frame name="Hours list" w="fill" h="fill" flex="col" p={36} gap={18} rounded={20} bg="#FFFFFF" stroke="#3B2314" strokeWidth={3} justify="center">
      <Text name="Card title?" w="fill" size={18} font="DM Sans" weight={700} letterSpacing={2} color="#9A3412">WEEKLY SCHEDULE</Text>
      <Frame name="Weekdays" w="fill" h="hug" flex="row" justify="between" items="center">
        <Text name="Weekdays label" size={25} font="DM Sans" weight={700} color="#2B180C">Mon – Thu</Text>
        <Text name="Weekdays time" size={25} font="DM Sans" weight={500} color="#2B180C">7:00 am – 4:00 pm</Text>
      </Frame>
      <Rectangle name="Rule 1?" w="fill" h={2} bg="#E6D5B8" />
      <Frame name="Friday" w="fill" h="hug" flex="row" justify="between" items="center">
        <Text name="Friday label" size={25} font="DM Sans" weight={700} color="#2B180C">Friday</Text>
        <Text name="Friday time" size={25} font="DM Sans" weight={500} color="#2B180C">7:00 am – 6:00 pm</Text>
      </Frame>
      <Rectangle name="Rule 2?" w="fill" h={2} bg="#E6D5B8" />
      <Frame name="Saturday" w="fill" h="hug" flex="row" justify="between" items="center">
        <Text name="Saturday label" size={25} font="DM Sans" weight={700} color="#2B180C">Saturday</Text>
        <Text name="Saturday time" size={25} font="DM Sans" weight={500} color="#2B180C">8:00 am – 5:00 pm</Text>
      </Frame>
      <Rectangle name="Rule 3?" w="fill" h={2} bg="#E6D5B8" />
      <Frame name="Sunday" w="fill" h="hug" flex="row" justify="between" items="center">
        <Text name="Sunday label" size={25} font="DM Sans" weight={700} color="#2B180C">Sunday</Text>
        <Text name="Sunday time" size={25} font="DM Sans" weight={700} color="#9A3412">Closed</Text>
      </Frame>
      <Text name="Holiday note?" w="fill" size={20} font="DM Sans" weight={500} color="#5C3820">Bank holidays: 8:00 am – 2:00 pm</Text>
    </Frame>
    <Rectangle name="Shop photo?" w="fill" h="fill" rounded={20} bg={linearGradient([['#F8E5C2', 0], ['#E7BC82', 0.55], ['#CC9357', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
  </Frame>
  <Frame name="Location" w="fill" h="hug" flex="row" justify="between" items="center" px={8}>
    <Text name="Address" size={24} font="DM Sans" weight={700} color="#2B180C">42 Bramble Street, Edinburgh</Text>
    <Text name="Phone?" size={24} font="DM Sans" weight={500} color="#5C3820">0131 496 0148</Text>
  </Frame>
</Frame>
