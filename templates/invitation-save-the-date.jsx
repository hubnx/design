<Frame name="Save the date" w={480} h={672} flex="col" p={28} gap={14} bg="#9E3F2B" items="center">
  <Frame name="Announcement ⇄" w="fill" h="fill" flex="col" gap={16} justify="center">
    <Frame name="Couple" w="fill" h="hug" flex="col" gap={2} items="center">
      <Text name="Headline" w="fill" textAlign="center" size={58} font="Caveat" weight={700} lineHeight="105%" color="#FFF4E2">Save the date</Text>
      <Text name="Couple names" w="fill" textAlign="center" size={46} font="Playfair Display" weight={600} lineHeight="115%" color="#FFF4E2">Nina &amp; Theo</Text>
      <Text name="Occasion" w="fill" textAlign="center" size={13} font="Montserrat" weight={700} letterSpacing="16%" color="#FFF4E2">ARE GETTING MARRIED</Text>
    </Frame>
    <Frame name="Calendar?" w="fill" h="hug" flex="col" p={16} gap={4} rounded={20} bg="#FFF4E2" items="center">
      <Text name="Month" w="fill" textAlign="center" size={18} font="Playfair Display" weight={700} color="#3B1A12">June 2027</Text>
      {[['S', 'M', 'T', 'W', 'T', 'F', 'S'], ['', '', '1', '2', '3', '4', '5'], ['6', '7', '8', '9', '10', '11', '12'], ['13', '14', '15', '16', '17', '18', '19'], ['20', '21', '22', '23', '24', '25', '26'], ['27', '28', '29', '30', '', '', '']].map(week => <Frame name="Week" w="hug" h="hug" flex="row" gap={12}>
        {week.map(day => <Frame name="Day" w={38} h={34} flex="col" items="center" justify="center" rounded={999} bg={day === '19' ? '#9E3F2B' : '#FFF4E2'}>
          <Text name="Day number" size={13} font="DM Sans" weight={day === '19' ? 700 : 500} color={day === '19' ? '#FFFFFF' : '#3B1A12'}>{day}</Text>
        </Frame>)}
      </Frame>)}
    </Frame>
  </Frame>
  <Frame name="Where and when" w="fill" h="hug" flex="col" gap={4} items="center">
    <Text name="Date" w="fill" textAlign="center" size={19} font="Playfair Display" weight={700} color="#FFF4E2">Saturday, June 19, 2027</Text>
    <Text name="Place" w="fill" textAlign="center" size={15} font="Montserrat" weight={600} color="#FFF4E2">Hood River, Oregon</Text>
    <Text name="Note?" w="fill" textAlign="center" size={14} font="Lora" italic={true} color="#FFF4E2">Invitation to follow</Text>
  </Frame>
</Frame>
