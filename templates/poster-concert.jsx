<Frame name="Concert poster" w={1056} h={1632} flex="col" p={68} gap={36} bg="#0B1020">
  <Frame name="Top bar" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Text name="Kicker?" size={22} font="DM Sans" weight={700} letterSpacing={4} color="#FCD34D">AUTUMN TOUR 2027</Text>
    <Text name="Hall tag?" size={22} font="DM Sans" weight={600} color="#CBD5E1">LIVE AT THE FOUNDRY</Text>
  </Frame>
  <Rectangle name="Stage photo?" w="fill" h="fill" rounded={28} bg={linearGradient([['#1E1B4B', 0], ['#9A3412', 0.55], ['#F59E0B', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
  <Frame name="Headliner" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Headline" w="fill" size={144} font="Bebas Neue" weight={400} lineHeight="90%" color="#FFFBEB">The Lantern Harbor</Text>
    <Text name="Subhead?" w="fill" size={30} font="DM Sans" weight={500} color="#CBD5E1">With special guests Marrow Creek and Clara Osei</Text>
  </Frame>
  <Frame name="Details ⇄" w="fill" h="hug" flex="row" gap={32} items="center">
    <Frame name="Showtime" w="fill" h="hug" flex="col" gap={10}>
      <Text name="Date" w="fill" size={42} font="DM Sans" weight={700} color="#FFFBEB">Saturday, October 16</Text>
      <Text name="Doors" w="fill" size={28} font="DM Sans" weight={500} color="#FCD34D">Doors 7:00 pm · Show 8:00 pm</Text>
      <Text name="Note?" w="fill" size={22} font="DM Sans" weight={400} color="#CBD5E1">All ages welcome · Seated balcony available</Text>
    </Frame>
    <Frame name="Tickets" w="hug" h="hug" flex="col" gap={8} px={36} py={26} rounded={24} bg="#162038" stroke="#F59E0B" strokeWidth={2}>
      <Text name="Ticket label" size={20} font="DM Sans" weight={700} letterSpacing={3} color="#FDE68A">TICKETS</Text>
      <Text name="Price" size={48} font="Bebas Neue" weight={400} lineHeight="100%" color="#FFFBEB">$24 Advance</Text>
      <Text name="Door price?" size={20} font="DM Sans" weight={400} color="#CBD5E1">$30 at the door</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} rounded={20} bg="#F59E0B">
    <Text name="Venue" size={24} font="DM Sans" weight={700} color="#0B1020">The Foundry Music Hall · 412 Mill St</Text>
    <Text name="Entry note?" size={24} font="DM Sans" weight={700} color="#0B1020">Advance tickets at the box office</Text>
  </Frame>
</Frame>
