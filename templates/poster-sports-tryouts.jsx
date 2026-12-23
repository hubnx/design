<Frame name="Sports tryouts poster" w={1056} h={1632} flex="col" bg="#121212">
  <Frame name="Top stripe" w="fill" h="hug" flex="row" justify="between" items="center" px={56} py={24} bg="#C81E1E">
    <Text name="Club" size={24} font="Montserrat" weight={800} letterSpacing="10%" color="#FFFFFF">LARCH FC ACADEMY</Text>
    <Text name="Season?" size={22} font="Montserrat" weight={700} letterSpacing="8%" color="#FFFFFF">FALL 2027 ROSTER</Text>
  </Frame>
  <Frame name="Field ⇄" w="fill" h="fill" flex="col">
    <Rectangle name="Action photo?" w="fill" h="fill" fills={[linearGradient([['#2C3647', 0], ['#9F1D2C', 0.55], ['#18181B', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Details" w="fill" h="hug" flex="col" px={56} py={44} gap={28} justify="center">
      <Frame name="Title group" w="fill" h="hug" flex="col" gap={8}>
        <Text name="Headline" w="fill" size={172} font="Bebas Neue" weight={400} lineHeight="88%" color="#FFFFFF">SOCCER TRYOUTS</Text>
        <Text name="Divisions" w="fill" size={28} font="Montserrat" weight={700} color="#F87171">Open to U14, U16 &amp; U18 travel players</Text>
      </Frame>
      <Frame name="Logistics" w="fill" h="hug" flex="row" gap={22} items="stretch">
        <Frame name="Schedule card" w="fill" h="hug" flex="col" p={26} gap={8} rounded={14} bg="#242424" justify="center">
          <Text name="When label?" w="fill" size={18} font="Montserrat" weight={800} letterSpacing="10%" color="#F87171">DATE &amp; CHECK-IN</Text>
          <Text name="Date" w="fill" size={44} font="Montserrat" weight={800} color="#FFFFFF">Saturday, Aug 21</Text>
          <Text name="Time" w="fill" size={21} font="Montserrat" weight={500} color="#E5E5E5">9:00 am check-in · Drills 9:30 am</Text>
        </Frame>
        <Frame name="Location card" w="fill" h="hug" flex="col" p={26} gap={8} rounded={14} bg="#242424" justify="center">
          <Text name="Where label?" w="fill" size={18} font="Montserrat" weight={800} letterSpacing="10%" color="#F87171">LOCATION</Text>
          <Text name="Venue" w="fill" size={30} font="Montserrat" weight={800} color="#FFFFFF">Westside Complex</Text>
          <Text name="Field note" w="fill" size={21} font="Montserrat" weight={500} color="#E5E5E5">Field 4 · 900 Stadium Dr, Austin</Text>
        </Frame>
      </Frame>
      <Frame name="Checklist?" w="fill" h="hug" flex="row" py={18} px={26} rounded={12} bg="#1E1E1E" items="center">
        <Text name="Gear" w="fill" size={20} font="Montserrat" weight={600} color="#E5E5E5">Bring cleats, shin guards, water, and one dark &amp; one white shirt.</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Register bar" w="fill" h="hug" flex="row" justify="between" items="center" px={56} py={26} bg="#FFFFFF">
    <Text name="Sign up" size={28} font="Montserrat" weight={800} color="#121212">Register at check-in</Text>
    <Text name="Fee" size={26} font="Montserrat" weight={800} color="#B91C1C">$15 · Tryout jersey included</Text>
  </Frame>
</Frame>
